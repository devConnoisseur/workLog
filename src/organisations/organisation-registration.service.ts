import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model } from 'mongoose';

import type { BotResponseInterface } from '../messaging/interfaces/bot-response.interface.js';
import { User } from './schemas/user.schema.js';
import { Organisation } from './schemas/organisation.schema.js';
import { Membership, MembershipRole, MembershipStatus } from './schemas/membership.schema.js';
import {
    RegistrationSession,
    RegistrationStep,
    type RegistrationSessionDocument,
} from './schemas/registration-session.schema.js';

const SESSION_DURATION_MS = 30 * 60 * 1000;
const CREATING_SESSION_DURATION_MS = 5 * 60 * 1000;

@Injectable()
export class OrganisationRegistrationService {
    private readonly logger = new Logger(OrganisationRegistrationService.name);

    constructor(
        @InjectModel(User.name)
        private readonly userModel: Model<User>,
        @InjectModel(Organisation.name)
        private readonly organisationModel: Model<Organisation>,
        @InjectModel(Membership.name)
        private readonly membershipModel: Model<Membership>,
        @InjectModel(RegistrationSession.name)
        private readonly registrationSessionModel: Model<RegistrationSession>,
        @InjectConnection()
        private readonly connection: Connection,
    ) {}

    async handleMessage(phoneNumber: string, message: string): Promise<BotResponseInterface | null> {
        const input = message.trim();
        const command = input.toLowerCase();

        if (!/^\d{7,15}$/.test(phoneNumber)) {
            return {
                text: 'I could not identify your WhatsApp number. Please contact WorkLog support.',
            };
        }

        if (['/start', 'start', 'main_menu'].includes(command)) {
            await this.registrationSessionModel.deleteOne({ phoneNumber }).exec();
            return null;
        }

        if (['/help', 'help'].includes(command)) {
            return null;
        }

        if (['/cancel', 'cancel', 'cancel_registration'].includes(command)) {
            return this.cancelRegistration(phoneNumber);
        }

        if (['/register', 'register', 'register_organisation'].includes(command)) {
            return this.startRegistration(phoneNumber);
        }

        const registration = await this.registrationSessionModel.findOne({ phoneNumber }).exec();

        if (!registration) {
            return null;
        }

        if (registration.expiresAt.getTime() <= Date.now()) {
            await this.registrationSessionModel.deleteOne({ phoneNumber }).exec();
            return {
                text: 'Your registration session has expired. Send /start and choose Register to begin again.',
                buttons: [{ id: 'main_menu', label: 'Main menu' }],
            };
        }

        switch (registration.step) {
            case RegistrationStep.AWAITING_ORGANISATION_NAME:
                return this.saveOrganisationName(registration, input);

            case RegistrationStep.AWAITING_OWNER_NAME:
                return this.saveOwnerName(registration, input);

            case RegistrationStep.AWAITING_CONFIRMATION:
                return this.handleConfirmation(phoneNumber, command);

            case RegistrationStep.CREATING:
                return {
                    text: 'Your organisation registration is being processed. Please wait a moment.',
                };

            default:
                return null;
        }
    }

    private async startRegistration(phoneNumber: string): Promise<BotResponseInterface> {
        await this.registrationSessionModel.findOneAndUpdate(
            { phoneNumber },
            {
                $set: {
                    step: RegistrationStep.AWAITING_ORGANISATION_NAME,
                    organisationName: '',
                    ownerName: '',
                    expiresAt: this.sessionExpiry(),
                },
            },
            { upsert: true, new: true, setDefaultsOnInsert: true },
        ).exec();

        return {
            text: [
                '🏢 *Let’s set up your organisation.*',
                '',
                'What is the full name of your company or organisation?',
                '',
                'You can send /cancel at any time to stop.',
            ].join('\n'),
            buttons: [{ id: 'cancel_registration', label: 'Cancel' }],
        };
    }

    private async saveOrganisationName(
        registration: RegistrationSessionDocument,
        input: string,
    ): Promise<BotResponseInterface> {
        const name = this.normaliseName(input);

        if (name.length < 2 || name.length > 100) {
            return {
                text: 'Please enter an organisation name between 2 and 100 characters.',
                buttons: [{ id: 'cancel_registration', label: 'Cancel' }],
            };
        }

        registration.organisationName = name;
        registration.step = RegistrationStep.AWAITING_OWNER_NAME;
        registration.expiresAt = this.sessionExpiry();
        await registration.save();

        return {
            text: [
                'Great. Your organisation will be *' + name + '*.',
                '',
                'What is your full name? You will be registered as the organisation owner.',
            ].join('\n'),
            buttons: [{ id: 'cancel_registration', label: 'Cancel' }],
        };
    }

    private async saveOwnerName(
        registration: RegistrationSessionDocument,
        input: string,
    ): Promise<BotResponseInterface> {
        const name = this.normaliseName(input);

        if (name.length < 2 || name.length > 80) {
            return {
                text: 'Please enter your name between 2 and 80 characters.',
                buttons: [{ id: 'cancel_registration', label: 'Cancel' }],
            };
        }

        registration.ownerName = name;
        registration.step = RegistrationStep.AWAITING_CONFIRMATION;
        registration.expiresAt = this.sessionExpiry();
        await registration.save();

        return this.confirmationResponse(registration.organisationName, name);
    }

    private async handleConfirmation(
        phoneNumber: string,
        command: string,
    ): Promise<BotResponseInterface> {
        if (['edit_organisation_name', 'edit', 'edit name'].includes(command)) {
            await this.registrationSessionModel.updateOne(
                { phoneNumber, step: RegistrationStep.AWAITING_CONFIRMATION },
                {
                    $set: {
                        step: RegistrationStep.AWAITING_ORGANISATION_NAME,
                        expiresAt: this.sessionExpiry(),
                    },
                },
            ).exec();

            return {
                text: 'No problem. What is the correct full name of your organisation?',
                buttons: [{ id: 'cancel_registration', label: 'Cancel' }],
            };
        }

        if (['cancel_registration', '/cancel', 'cancel'].includes(command)) {
            return this.cancelRegistration(phoneNumber);
        }

        if (['confirm_registration', 'confirm', 'yes'].includes(command)) {
            return this.createOrganisation(phoneNumber);
        }

        const registration = await this.registrationSessionModel.findOne({ phoneNumber }).exec();

        if (!registration) {
            return {
                text: 'Your registration session is no longer available. Send /register to start again.',
                buttons: [{ id: 'main_menu', label: 'Main menu' }],
            };
        }

        return this.confirmationResponse(registration.organisationName, registration.ownerName);
    }

    private async createOrganisation(phoneNumber: string): Promise<BotResponseInterface> {
        const claimedRegistration = await this.registrationSessionModel.findOneAndUpdate(
            {
                phoneNumber,
                step: RegistrationStep.AWAITING_CONFIRMATION,
                expiresAt: { $gt: new Date() },
            },
            {
                $set: {
                    step: RegistrationStep.CREATING,
                    expiresAt: new Date(Date.now() + CREATING_SESSION_DURATION_MS),
                },
            },
            { new: true },
        ).exec();

        if (!claimedRegistration) {
            const current = await this.registrationSessionModel.findOne({ phoneNumber }).exec();

            if (current?.step === RegistrationStep.CREATING) {
                return { text: 'Your organisation registration is already being processed. Please wait a moment.' };
            }

            return {
                text: 'Your registration session has expired. Send /register to start again.',
                buttons: [{ id: 'main_menu', label: 'Main menu' }],
            };
        }

        let mongoSession: ClientSession | undefined;

        try {
            mongoSession = await this.connection.startSession();

            await mongoSession.withTransaction(async () => {
                let user = await this.userModel.findOne({ phoneNumber }).session(mongoSession!).exec();

                if (!user) {
                    const [createdUser] = await this.userModel.create(
                        [{ phoneNumber, fullName: claimedRegistration.ownerName }],
                        { session: mongoSession },
                    );
                    user = createdUser;
                } else if (user.fullName !== claimedRegistration.ownerName) {
                    user.fullName = claimedRegistration.ownerName;
                    await user.save({ session: mongoSession });
                }

                const [organisation] = await this.organisationModel.create(
                    [{
                        name: claimedRegistration.organisationName,
                        createdBy: user._id,
                    }],
                    { session: mongoSession },
                );

                await this.membershipModel.create(
                    [{
                        userId: user._id,
                        organisationId: organisation._id,
                        role: MembershipRole.OWNER,
                        status: MembershipStatus.ACTIVE,
                    }],
                    { session: mongoSession },
                );

                await this.registrationSessionModel.deleteOne({
                    _id: claimedRegistration._id,
                    step: RegistrationStep.CREATING,
                }).session(mongoSession!).exec();
            });

            return {
                text: [
                    '🎉 *Your WorkLog organisation is ready!*',
                    '',
                    '*Organisation:* ' + claimedRegistration.organisationName,
                    '*Owner:* ' + claimedRegistration.ownerName,
                    '*WhatsApp:* +' + phoneNumber,
                    '*Role:* Owner',
                    '',
                    'Your organisation has been created and your owner account is ready.',
                    'You can now invite your team to WorkLog.',
                ].join('\n'),
                buttons: [{ id: 'main_menu', label: 'Main menu' }],
            };
        } catch (error) {
            this.logger.error(
                'Organisation registration failed',
                error instanceof Error ? error.stack : String(error),
            );

            await this.registrationSessionModel.updateOne(
                { phoneNumber, step: RegistrationStep.CREATING },
                {
                    $set: {
                        step: RegistrationStep.AWAITING_CONFIRMATION,
                        expiresAt: this.sessionExpiry(),
                    },
                },
            ).exec().catch(() => undefined);

            return {
                text: [
                    'I could not complete your registration just now.',
                    '',
                    'Your details have been kept. Please tap Confirm to try again.',
                ].join('\n'),
                buttons: [
                    { id: 'confirm_registration', label: 'Confirm' },
                    { id: 'edit_organisation_name', label: 'Edit org name' },
                    { id: 'cancel_registration', label: 'Cancel' },
                ],
            };
        } finally {
            await mongoSession?.endSession();
        }
    }

    private async cancelRegistration(phoneNumber: string): Promise<BotResponseInterface> {
        const result = await this.registrationSessionModel.deleteOne({ phoneNumber }).exec();

        return {
            text: result.deletedCount
                ? 'Your organisation registration has been cancelled.'
                : 'There is no active organisation registration to cancel.',
            buttons: [{ id: 'main_menu', label: 'Main menu' }],
        };
    }

    private confirmationResponse(organisationName: string, ownerName: string): BotResponseInterface {
        return {
            text: [
                'Please confirm your organisation details:',
                '',
                '*Organisation:* ' + organisationName,
                '*Owner:* ' + ownerName,
                '',
                'Would you like to create this organisation?',
            ].join('\n'),
            buttons: [
                { id: 'confirm_registration', label: 'Confirm' },
                { id: 'edit_organisation_name', label: 'Edit org name' },
                { id: 'cancel_registration', label: 'Cancel' },
            ],
        };
    }

    private normaliseName(value: string): string {
        return value.trim().replace(/\s+/gu, ' ');
    }

    private sessionExpiry(): Date {
        return new Date(Date.now() + SESSION_DURATION_MS);
    }
}
