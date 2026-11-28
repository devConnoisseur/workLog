import { OrganisationRegistrationService } from './organisation-registration.service.js';
import { RegistrationSession, RegistrationStep } from './schemas/registration-session.schema.js';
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
    let connection: { startSession: ReturnType<typeof vi.fn> };

    beforeEach(() => {
        userModel = {
            findOne: vi.fn().mockReturnValue(query(null)),
            create: vi.fn(),
        };
        organisationModel = {
            create: vi.fn(),
        };
        membershipModel = {
            create: vi.fn(),
        };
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
            connection as unknown as Connection,
        );
    });

    it('starts organisation registration', async () => {
        const response = await service.handleMessage('2349000000000', 'register_organisation');

        expect(response?.text).toContain('full name of your company');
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

    it('collects and validates the organisation name', async () => {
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
        expect(registration.step).toBe(RegistrationStep.AWAITING_OWNER_NAME);
        expect(valid?.text).toContain('What is your full name?');
        expect(registration.save).toHaveBeenCalledOnce();
    });

    it('collects the owner name and asks for confirmation', async () => {
        const registration = {
            step: RegistrationStep.AWAITING_OWNER_NAME,
            organisationName: 'Acme Limited',
            ownerName: '',
            expiresAt: new Date(Date.now() + 60_000),
            save: vi.fn(),
        };
        registrationSessionModel.findOne.mockReturnValue(query(registration));

        const response = await service.handleMessage('2349000000000', 'Alex Doe');

        expect(registration.ownerName).toBe('Alex Doe');
        expect(registration.step).toBe(RegistrationStep.AWAITING_CONFIRMATION);
        expect(response?.text).toContain('Acme Limited');
        expect(response?.buttons?.map((button) => button.id)).toEqual([
            'confirm_registration',
            'edit_organisation_name',
            'cancel_registration',
        ]);
    });

    it('creates the user, organisation and owner membership in one transaction', async () => {
        const registration = {
            _id: 'registration-id',
            step: RegistrationStep.AWAITING_CONFIRMATION,
            organisationName: 'Acme Limited',
            ownerName: 'Alex Doe',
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
});
