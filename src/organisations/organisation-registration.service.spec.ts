import { OrganisationRegistrationService } from './organisation-registration.service.js';
import { RegistrationSession, RegistrationSessionSchema, RegistrationStep } from './schemas/registration-session.schema.js';
import { Membership, MembershipRole, MembershipStatus } from './schemas/membership.schema.js';
import { Organisation } from './schemas/organisation.schema.js';
import { User } from './schemas/user.schema.js';
import type { Connection, Model } from 'mongoose';

const query = <T>(value: T) => ({
    exec: vi.fn().mockResolvedValue(value),
    session: vi.fn().mockReturnThis(),
});

describe('OrganisationRegistrationService', () => {
    let service: OrganisationRegistrationService;
    let userModel: Record<string, ReturnType<typeof vi.fn>>;
    let organisationModel: Record<string, ReturnType<typeof vi.fn>>;
    let membershipModel: Record<string, ReturnType<typeof vi.fn>>;
    let registrationSessionModel: Record<string, ReturnType<typeof vi.fn>>;
    let ownerInvitationModel: Record<string, ReturnType<typeof vi.fn>>;
    let connection: { startSession: ReturnType<typeof vi.fn> };

    beforeEach(() => {
        process.env.WHATSAPP_REGISTRATION_FLOW_ID = 'test-flow-id';
        process.env.WHATSAPP_REGISTRATION_FLOW_MODE = 'draft';
        userModel = {
            findOne: vi.fn().mockReturnValue(query(null)),
            create: vi.fn(),
        };
        organisationModel = { create: vi.fn() };
        membershipModel = { create: vi.fn() };
        ownerInvitationModel = { findOne: vi.fn().mockReturnValue(query(null)), create: vi.fn() };
        registrationSessionModel = {
            findOneAndUpdate: vi.fn().mockReturnValue(query(null)),
            findOne: vi.fn().mockReturnValue(query(null)),
            updateOne: vi.fn().mockReturnValue(query({ modifiedCount: 1 })),
            deleteOne: vi.fn().mockReturnValue(query({ deletedCount: 1 })),
        };
        connection = {
            startSession: vi.fn().mockResolvedValue({
                withTransaction: vi.fn(async (callback: () => Promise<void>) => callback()),
                endSession: vi.fn(),
            }),
        };

        service = new OrganisationRegistrationService(
            userModel as unknown as Model<User>,
            organisationModel as unknown as Model<Organisation>,
            membershipModel as unknown as Model<Membership>,
            registrationSessionModel as unknown as Model<RegistrationSession>,
            ownerInvitationModel as unknown as Model<any>,
            connection as unknown as Connection,
        );
    });

    it('allows blank fields while a registration session is waiting for user input', () => {
        expect(RegistrationSessionSchema.path('organisationName').options.required).not.toBe(true);
        expect(RegistrationSessionSchema.path('ownerName').options.required).not.toBe(true);
        expect(RegistrationSessionSchema.path('flowToken').options.required).not.toBe(true);
    });

    it('starts a registration session', async () => {
        const response = await service.handleMessage('2349000000000', 'register_organisation');

        expect(response?.text).toContain('Complete the form below');
        expect(registrationSessionModel.findOneAndUpdate).toHaveBeenCalledWith(
            { phoneNumber: '2349000000000' },
            expect.objectContaining({
                $set: expect.objectContaining({
                    step: RegistrationStep.AWAITING_ORGANISATION_NAME,
                }),
            }),
            expect.objectContaining({ upsert: true, new: true }),
        );
    });

    it('starts chat-based registration without opening a blocked WhatsApp Flow', async () => {
        process.env.WHATSAPP_REGISTRATION_FLOW_MODE = 'chat';

        const response = await service.handleMessage('2349000000000', 'register_organisation');

        expect(response?.text).toContain('full name of your company or organisation');
        expect(response?.flow).toBeUndefined();
        expect(registrationSessionModel.findOneAndUpdate).toHaveBeenCalledWith(
            { phoneNumber: '2349000000000' },
            expect.objectContaining({
                $set: expect.objectContaining({
                    step: RegistrationStep.AWAITING_ORGANISATION_NAME,
                    flowToken: null,
                }),
            }),
            expect.objectContaining({ upsert: true, new: true }),
        );
    });

    it('validates and saves a new organisation name, then asks who registered it', async () => {
        const registration = {
            step: RegistrationStep.AWAITING_ORGANISATION_NAME,
            organisationName: '',
            ownerName: '',
            expiresAt: new Date(Date.now() + 60_000),
            save: vi.fn(),
        };
        registrationSessionModel.findOne.mockReturnValue(query(registration));

        const invalid = await service.handleMessage('2349000000000', 'A');
        expect(invalid?.text).toContain('between 2 and 100');

        const valid = await service.handleMessage('2349000000000', '  Acme   Limited  ');
        expect(registration.organisationName).toBe('Acme Limited');
        expect(registration.step).toBe(RegistrationStep.AWAITING_REGISTRANT_NAME);
        expect(valid?.text).toContain('What is your full name?');
        expect(registration.save).not.toHaveBeenCalled();
        expect(registrationSessionModel.updateOne).toHaveBeenCalledWith(
            { phoneNumber: '2349000000000', step: RegistrationStep.AWAITING_ORGANISATION_NAME },
            {
                $set: {
                    organisationName: 'Acme Limited',
                    step: RegistrationStep.AWAITING_REGISTRANT_NAME,
                    expiresAt: expect.any(Date),
                },
            },
            { runValidators: false },
        );
    });

    it('saves the registrant name and asks whether they are the owner', async () => {
        const registration = {
            phoneNumber: '2349000000000',
            step: RegistrationStep.AWAITING_REGISTRANT_NAME,
            organisationName: 'Acme Limited',
            ownerName: '',
            registrantName: '',
            expiresAt: new Date(Date.now() + 60_000),
        };
        registrationSessionModel.findOne.mockReturnValue(query(registration));
        const response = await service.handleMessage('2349000000000', 'Alex Doe');
        expect(registration.registrantName).toBe('Alex Doe');
        expect(registration.step).toBe(RegistrationStep.AWAITING_OWNER_STATUS);
        expect(response?.text).toContain('Are you the owner');
    });

    it('reuses an existing user and their saved name when starting another organisation', async () => {
        const registration = {
            step: RegistrationStep.AWAITING_ORGANISATION_NAME,
            organisationName: '',
            ownerName: '',
            expiresAt: new Date(Date.now() + 60_000),
            save: vi.fn(),
        };
        registrationSessionModel.findOne.mockReturnValue(query(registration));
        userModel.findOne.mockReturnValue(query({
            _id: 'user-id',
            phoneNumber: '2349000000000',
            fullName: 'Existing Name',
        }));

        const response = await service.handleMessage('2349000000000', 'Second Company');

        expect(registration.registrantName).toBe('Existing Name');
        expect(registration.step).toBe(RegistrationStep.AWAITING_OWNER_STATUS);
        expect(response?.text).toContain('Are you the owner');
        expect(userModel.create).not.toHaveBeenCalled();
    });

    it('allows the user to choose which registration detail to edit', async () => {
        registrationSessionModel.findOne.mockReturnValue(query({
            step: RegistrationStep.AWAITING_CONFIRMATION,
            expiresAt: new Date(Date.now() + 60_000),
        }));

        const response = await service.handleMessage('2349000000000', 'edit_registration_details');

        expect(response?.buttons?.map((button) => button.id)).toEqual([
            'edit_organisation_name',
            'edit_owner_name',
            'back_to_confirmation',
        ]);
        expect(registrationSessionModel.updateOne).toHaveBeenCalledWith(
            { phoneNumber: '2349000000000', step: RegistrationStep.AWAITING_CONFIRMATION },
            { $set: { step: RegistrationStep.AWAITING_EDIT_FIELD, expiresAt: expect.any(Date) } },
        );
    });


    it('saves an edited organisation name and returns to confirmation', async () => {
        const registration = {
            step: RegistrationStep.AWAITING_EDIT_ORGANISATION_NAME,
            organisationName: 'Old Name',
            ownerName: 'Alex Doe',
            expiresAt: new Date(Date.now() + 60_000),
            save: vi.fn(),
        };
        registrationSessionModel.findOne.mockReturnValue(query(registration));

        const response = await service.handleMessage('2349000000000', 'New Company');

        expect(registration.organisationName).toBe('New Company');
        expect(registration.step).toBe(RegistrationStep.AWAITING_CONFIRMATION);
        expect(response?.text).toContain('New Company');
        expect(registration.save).toHaveBeenCalledOnce();
    });

    it('saves an edited owner name and returns to confirmation', async () => {
        const registration = {
            step: RegistrationStep.AWAITING_EDIT_OWNER_NAME,
            organisationName: 'Acme Limited',
            ownerName: 'Old Name',
            expiresAt: new Date(Date.now() + 60_000),
            save: vi.fn(),
        };
        registrationSessionModel.findOne.mockReturnValue(query(registration));

        const response = await service.handleMessage('2349000000000', 'Alex Doe');

        expect(registration.ownerName).toBe('Alex Doe');
        expect(registration.step).toBe(RegistrationStep.AWAITING_CONFIRMATION);
        expect(response?.text).toContain('Alex Doe');
        expect(registration.save).toHaveBeenCalledOnce();
    });

    it('creates user, organisation and owner membership in one transaction', async () => {
        const registration = {
            _id: 'registration-id',
            step: RegistrationStep.AWAITING_CONFIRMATION,
            organisationName: 'Acme Limited',
            ownerName: 'Alex Doe',
            registrantName: 'Alex Doe',
            registrantIsOwner: true,
            expiresAt: new Date(Date.now() + 60_000),
        };
        const claimed = { ...registration, step: RegistrationStep.CREATING };
        registrationSessionModel.findOne.mockReturnValue(query(registration));
        registrationSessionModel.findOneAndUpdate.mockReturnValue(query(claimed));

        const user = { _id: 'user-id', phoneNumber: '2349000000000', fullName: 'Alex Doe' };
        const organisation = { _id: 'organisation-id', name: 'Acme Limited' };
        userModel.create.mockResolvedValue([user]);
        organisationModel.create.mockResolvedValue([organisation]);
        membershipModel.create.mockResolvedValue([{
            userId: 'user-id',
            organisationId: 'organisation-id',
            role: MembershipRole.OWNER,
            status: MembershipStatus.ACTIVE,
        }]);

        const response = await service.handleMessage('2349000000000', 'confirm_registration');

        expect(userModel.create).toHaveBeenCalledOnce();
        expect(organisationModel.create).toHaveBeenCalledOnce();
        expect(membershipModel.create).toHaveBeenCalledWith(
            [expect.objectContaining({
                userId: 'user-id',
                organisationId: 'organisation-id',
                role: MembershipRole.OWNER,
                status: MembershipStatus.ACTIVE,
            })],
            expect.objectContaining({ session: expect.any(Object) }),
        );
        expect(response?.text).toContain('Your WorkLog organisation is ready');
        expect(registrationSessionModel.deleteOne).toHaveBeenCalled();
    });

    it('creates a pending-owner organisation and an expiring invitation when registrant is not the owner', async () => {
        const registration = {
            _id: 'registration-id',
            step: RegistrationStep.AWAITING_CONFIRMATION,
            organisationName: 'Acme Limited',
            ownerName: '',
            registrantName: 'Office Manager',
            registrantIsOwner: false,
            expiresAt: new Date(Date.now() + 60_000),
        };
        registrationSessionModel.findOneAndUpdate.mockReturnValue(query({ ...registration, step: RegistrationStep.CREATING }));
        userModel.create.mockResolvedValue([{ _id: 'registrant-id', phoneNumber: '2349000000000', fullName: 'Office Manager' }]);
        organisationModel.create.mockResolvedValue([{ _id: 'organisation-id', name: 'Acme Limited' }]);
        process.env.WHATSAPP_BOT_PHONE_NUMBER = '2348000000000';

        const response = await service.handleMessage('2349000000000', 'confirm_registration');

        expect(organisationModel.create).toHaveBeenCalledWith(
            [expect.objectContaining({ ownerUserId: null, status: 'PENDING_OWNER', createdBy: 'registrant-id' })],
            expect.any(Object),
        );
        expect(ownerInvitationModel.create).toHaveBeenCalledWith(
            [expect.objectContaining({ organisationId: 'organisation-id', createdBy: 'registrant-id', status: 'PENDING', expiresAt: expect.any(Date), tokenHash: expect.any(String) })],
            expect.any(Object),
        );
        expect(membershipModel.create).not.toHaveBeenCalled();
        expect(response?.text).toContain('waiting for its owner');
        expect(response?.text).toContain('owner_accept_');
    });

    it('does not overwrite an existing user name when registering another organisation', async () => {
        const registration = {
            _id: 'registration-id',
            step: RegistrationStep.AWAITING_CONFIRMATION,
            organisationName: 'Second Company',
            ownerName: 'Existing Name',
            registrantName: 'Existing Name',
            registrantIsOwner: true,
            expiresAt: new Date(Date.now() + 60_000),
        };
        const claimed = { ...registration, step: RegistrationStep.CREATING };
        registrationSessionModel.findOne.mockReturnValue(query(registration));
        registrationSessionModel.findOneAndUpdate.mockReturnValue(query(claimed));

        const existingUser = {
            _id: 'user-id',
            phoneNumber: '2349000000000',
            fullName: 'Existing Name',
            save: vi.fn(),
        };
        userModel.findOne.mockReturnValue(query(existingUser));
        organisationModel.create.mockResolvedValue([{ _id: 'org-2', name: 'Second Company' }]);

        const response = await service.handleMessage('2349000000000', 'confirm_registration');

        expect(userModel.create).not.toHaveBeenCalled();
        expect(existingUser.save).not.toHaveBeenCalled();
        expect(membershipModel.create).toHaveBeenCalledWith(
            [expect.objectContaining({ userId: 'user-id', role: MembershipRole.OWNER })],
            expect.any(Object),
        );
        expect(response?.text).toContain('Second Company');
    });

    it('does not cancel a registration while creation is in progress', async () => {
        registrationSessionModel.findOne.mockReturnValue(query({
            step: RegistrationStep.CREATING,
            expiresAt: new Date(Date.now() + 60_000),
        }));

        const response = await service.handleMessage('2349000000000', 'cancel_registration');

        expect(response?.text).toContain('being processed');
        expect(registrationSessionModel.deleteOne).not.toHaveBeenCalled();
    });

    it('cancels an active registration', async () => {
        const response = await service.handleMessage('2349000000000', 'cancel_registration');

        expect(registrationSessionModel.deleteOne).toHaveBeenCalledWith({ phoneNumber: '2349000000000' });
        expect(response?.text).toContain('cancelled');
    });

    it('rejects invalid WhatsApp phone numbers', async () => {
        const response = await service.handleMessage('not-a-phone', 'register_organisation');

        expect(response?.text).toContain('could not identify');
        expect(registrationSessionModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('does not clear a registration while its creation is in progress on /start', async () => {
        registrationSessionModel.findOne.mockReturnValue(query({
            step: RegistrationStep.CREATING,
            expiresAt: new Date(Date.now() + 60_000),
        }));

        const response = await service.handleMessage('2349000000000', '/start');

        expect(response?.text).toContain('being processed');
        expect(registrationSessionModel.deleteOne).not.toHaveBeenCalled();
    });
});
