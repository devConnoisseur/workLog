import { Injectable, Logger } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'node:crypto';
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

    async handleFlowSubmission(phoneNumber: string, flowToken: string, payload: { organisation_name?: unknown; owner_name?: unknown }): Promise<BotResponseInterface> {
        const registration = await this.registrationSessionModel.findOne({ phoneNumber }).exec();
        if (!registration || registration.expiresAt.getTime() <= Date.now() || !registration.flowToken || !flowToken) {
            return { text: 'This registration form has expired. Send /start and choose Register again.' };
        }
        const expected = Buffer.from(registration.flowToken);
        const actual = Buffer.from(flowToken);
        if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
            return { text: 'This registration form is not valid for this session. Please start again with /start.' };
        }
        if (registration.step !== RegistrationStep.AWAITING_ORGANISATION_NAME) {
            if (registration.step === RegistrationStep.AWAITING_CONFIRMATION) return this.confirmationResponse(registration.organisationName, registration.ownerName);
            return this.processingResponse();
        }
        const organisationName = typeof payload.organisation_name === 'string' ? this.normaliseName(payload.organisation_name) : '';
        const submittedOwnerName = typeof payload.owner_name === 'string' ? this.normaliseName(payload.owner_name) : '';
        if (organisationName.length < 2 || organisationName.length > 100 || submittedOwnerName.length < 2 || submittedOwnerName.length > 80) {
            return { text: 'Please complete both fields with valid information. Send /start and choose Register to try again.' };
        }
        const existingUser = await this.userModel.findOne({ phoneNumber }).exec();
        registration.organisationName = organisationName;
        registration.ownerName = existingUser?.fullName ?? submittedOwnerName;
        registration.step = RegistrationStep.AWAITING_CONFIRMATION;
        registration.expiresAt = this.sessionExpiry();
        await registration.save();
        return this.confirmationResponse(registration.organisationName, registration.ownerName);
    }

    async handleMessage(phoneNumber: string, message: string): Promise<BotResponseInterface | null> {
        const input = message.trim();
        const command = input.toLowerCase();

        if (!/^\d{7,15}$/.test(phoneNumber)) {
            return {
                text: 'I could not identify your WhatsApp number. Please contact WorkLog support.',
            };
        }

        if (['/start', 'start', 'main_menu'].includes(command)) {
            const current = await this.registrationSessionModel.findOne({ phoneNumber }).exec();

            if (current?.step === RegistrationStep.CREATING && current.expiresAt.getTime() > Date.now()) {
                return this.processingResponse();
            }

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

        if (this.isGreeting(input) || input.startsWith('/')) {
            return this.currentStepResponse(registration);
        }

        switch (registration.step) {
            case RegistrationStep.AWAITING_ORGANISATION_NAME:
                return this.saveOrganisationName(registration, phoneNumber, input);

            case RegistrationStep.AWAITING_OWNER_NAME:
                return this.saveOwnerName(registration, input);

            case RegistrationStep.AWAITING_CONFIRMATION:
                return this.handleConfirmation(phoneNumber, command);

            case RegistrationStep.AWAITING_EDIT_FIELD:
                return this.handleEditField(phoneNumber, command);

            case RegistrationStep.AWAITING_EDIT_ORGANISATION_NAME:
                return this.saveEditedOrganisationName(registration, input);

            case RegistrationStep.AWAITING_EDIT_OWNER_NAME:
                return this.saveEditedOwnerName(registration, input);

            case RegistrationStep.CREATING:
                return this.processingResponse();

            default:
                return null;
        }
    }

    private isGreeting(input: string): boolean {
        return /^(hi|hello|hey|hiya|good morning|good afternoon|good evening)[!.?]*$/iu.test(input.trim());
    }

    private currentStepResponse(registration: RegistrationSessionDocument): BotResponseInterface {
        switch (registration.step) {
            case RegistrationStep.AWAITING_ORGANISATION_NAME:
                return this.askForOrganisationName();
            case RegistrationStep.AWAITING_OWNER_NAME:
                return this.askForOwnerName();
            case RegistrationStep.AWAITING_CONFIRMATION:
                return this.confirmationResponse(registration.organisationName, registration.ownerName);
            case RegistrationStep.AWAITING_EDIT_FIELD:
                return this.editOptionsResponse();
            case RegistrationStep.AWAITING_EDIT_ORGANISATION_NAME:
                return this.askForOrganisationName(true);
            case RegistrationStep.AWAITING_EDIT_OWNER_NAME:
                return this.askForOwnerName(true);
            case RegistrationStep.CREATING:
                return this.processingResponse();
            default:
                return { text: 'Please follow the current registration step, or send /cancel to stop.' };
        }
    }

    private async startRegistration(phoneNumber: string): Promise<BotResponseInterface> {
        const current = await this.registrationSessionModel.findOne({ phoneNumber }).exec();
        if (current?.step === RegistrationStep.CREATING && current.expiresAt.getTime() > Date.now()) return this.processingResponse();

        const flowMode = process.env.WHATSAPP_REGISTRATION_FLOW_MODE ?? 'draft';
        const useFlow = flowMode !== 'chat';
        const flowId = process.env.WHATSAPP_REGISTRATION_FLOW_ID;

        if (useFlow && !flowId) {
            return { text: 'Organisation registration is not configured yet. Please contact WorkLog support.' };
        }

        const flowToken = useFlow ? randomBytes(24).toString('hex') : null;
        await this.registrationSessionModel.findOneAndUpdate(
            { phoneNumber },
            { $set: {
                step: RegistrationStep.AWAITING_ORGANISATION_NAME,
                organisationName: '',
                ownerName: '',
                flowToken,
                expiresAt: this.sessionExpiry(),
            } },
            { upsert: true, new: true, setDefaultsOnInsert: true },
        ).exec();

        if (!useFlow) {
            return this.askForOrganisationName();
        }

        return {
            text: '🏢 Complete the form below to register your organisation.',
            flow: { id: flowId!, token: flowToken!, cta: 'Register organisation' },
        };
    }

    private async saveOrganisationName(
        registration: RegistrationSessionDocument,
        phoneNumber: string,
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
        registration.expiresAt = this.sessionExpiry();

        const existingUser = await this.userModel.findOne({ phoneNumber }).exec();

        if (existingUser) {
            registration.ownerName = existingUser.fullName;
            registration.step = RegistrationStep.AWAITING_CONFIRMATION;
            await registration.save();

            return this.confirmationResponse(name, existingUser.fullName);
        }

        registration.step = RegistrationStep.AWAITING_OWNER_NAME;
        await this.registrationSessionModel.updateOne(
            {
                phoneNumber,
                step: RegistrationStep.AWAITING_ORGANISATION_NAME,
            },
            {
                $set: {
                    organisationName: name,
                    step: RegistrationStep.AWAITING_OWNER_NAME,
                    expiresAt: registration.expiresAt,
                },
            },
            { runValidators: false },
        ).exec();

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
        if (['edit_registration_details', 'edit', 'edit details'].includes(command)) {
            await this.registrationSessionModel.updateOne(
                { phoneNumber, step: RegistrationStep.AWAITING_CONFIRMATION },
                {
                    $set: {
                        step: RegistrationStep.AWAITING_EDIT_FIELD,
                        expiresAt: this.sessionExpiry(),
                    },
                },
            ).exec();

            return this.editOptionsResponse();
        }

        if (command === 'edit_organisation_name') {
            await this.setRegistrationStep(phoneNumber, RegistrationStep.AWAITING_EDIT_ORGANISATION_NAME);
            return this.askForOrganisationName(true);
        }

        if (command === 'edit_owner_name') {
            await this.setRegistrationStep(phoneNumber, RegistrationStep.AWAITING_EDIT_OWNER_NAME);
            return this.askForOwnerName(true);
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

    private async handleEditField(
        phoneNumber: string,
        command: string,
    ): Promise<BotResponseInterface> {
        if (command === 'edit_organisation_name') {
            await this.setRegistrationStep(phoneNumber, RegistrationStep.AWAITING_EDIT_ORGANISATION_NAME);
            return this.askForOrganisationName(true);
        }

        if (command === 'edit_owner_name') {
            await this.setRegistrationStep(phoneNumber, RegistrationStep.AWAITING_EDIT_OWNER_NAME);
            return this.askForOwnerName(true);
        }

        if (command === 'back_to_confirmation') {
            const registration = await this.registrationSessionModel.findOne({ phoneNumber }).exec();

            if (!registration) {
                return {
                    text: 'Your registration session is no longer available. Send /register to start again.',
                    buttons: [{ id: 'main_menu', label: 'Main menu' }],
                };
            }

            registration.step = RegistrationStep.AWAITING_CONFIRMATION;
            registration.expiresAt = this.sessionExpiry();
            await registration.save();

            return this.confirmationResponse(registration.organisationName, registration.ownerName);
        }

        return this.editOptionsResponse();
    }

    private async saveEditedOrganisationName(
        registration: RegistrationSessionDocument,
        input: string,
    ): Promise<BotResponseInterface> {
        const name = this.normaliseName(input);

        if (name.length < 2 || name.length > 100) {
            return this.askForOrganisationName(true, 'Please enter an organisation name between 2 and 100 characters.');
        }

        registration.organisationName = name;
        registration.step = RegistrationStep.AWAITING_CONFIRMATION;
        registration.expiresAt = this.sessionExpiry();
        await registration.save();

        return this.confirmationResponse(registration.organisationName, registration.ownerName);
    }

    private async saveEditedOwnerName(
        registration: RegistrationSessionDocument,
        input: string,
    ): Promise<BotResponseInterface> {
        const name = this.normaliseName(input);

        if (name.length < 2 || name.length > 80) {
            return this.askForOwnerName(true, 'Please enter your name between 2 and 80 characters.');
        }

        registration.ownerName = name;
        registration.step = RegistrationStep.AWAITING_CONFIRMATION;
        registration.expiresAt = this.sessionExpiry();
        await registration.save();

        return this.confirmationResponse(registration.organisationName, registration.ownerName);
    }

    private async setRegistrationStep(phoneNumber: string, step: RegistrationStep): Promise<void> {
        await this.registrationSessionModel.updateOne(
            { phoneNumber },
            { $set: { step, expiresAt: this.sessionExpiry() } },
        ).exec();
    }

    private askForOrganisationName(
        editing = false,
        message = 'What is the full name of your company or organisation?',
    ): BotResponseInterface {
        return {
            text: editing
                ? '✏️ *Update organisation name*\n\n' + message
                : message,
            buttons: [{ id: 'cancel_registration', label: 'Cancel' }],
        };
    }

    private askForOwnerName(
        editing = false,
        message = 'What is your full name?',
    ): BotResponseInterface {
        return {
            text: editing
                ? '✏️ *Update owner name*\n\n' + message
                : message,
            buttons: [{ id: 'cancel_registration', label: 'Cancel' }],
        };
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
                return this.processingResponse();
            }

            return {
                text: 'Your registration session has expired. Send /register to start again.',
                buttons: [{ id: 'main_menu', label: 'Main menu' }],
            };
        }

        let mongoSession: ClientSession | undefined;
        let ownerName = claimedRegistration.ownerName;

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

                ownerName = user.fullName;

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
                    '*Owner:* ' + ownerName,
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
                    { id: 'edit_registration_details', label: 'Edit details' },
                    { id: 'cancel_registration', label: 'Cancel' },
                ],
            };
        } finally {
            await mongoSession?.endSession();
        }
    }

    private async cancelRegistration(phoneNumber: string): Promise<BotResponseInterface> {
        const current = await this.registrationSessionModel.findOne({ phoneNumber }).exec();

        if (current?.step === RegistrationStep.CREATING && current.expiresAt.getTime() > Date.now()) {
            return this.processingResponse();
        }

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
                { id: 'edit_registration_details', label: 'Edit details' },
                { id: 'cancel_registration', label: 'Cancel' },
            ],
        };
    }

    private editOptionsResponse(): BotResponseInterface {
        return {
            text: 'Which registration detail would you like to change?',
            buttons: [
                { id: 'edit_organisation_name', label: 'Org name' },
                { id: 'edit_owner_name', label: 'Owner name' },
                { id: 'back_to_confirmation', label: 'Back' },
            ],
        };
    }

    private processingResponse(): BotResponseInterface {
        return {
            text: 'Your organisation registration is being processed. Please wait a moment.',
        };
    }

    private normaliseName(value: string): string {
        return value.trim().replace(/\s+/gu, ' ');
    }

    private sessionExpiry(): Date {
        return new Date(Date.now() + SESSION_DURATION_MS);
    }
}
