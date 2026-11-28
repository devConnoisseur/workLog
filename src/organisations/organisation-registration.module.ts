import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { OrganisationRegistrationService } from './organisation-registration.service.js';
import { User, UserSchema } from './schemas/user.schema.js';
import { Organisation, OrganisationSchema } from './schemas/organisation.schema.js';
import { Membership, MembershipSchema } from './schemas/membership.schema.js';
import { RegistrationSession, RegistrationSessionSchema } from './schemas/registration-session.schema.js';
import { OwnerInvitation, OwnerInvitationSchema } from './schemas/owner-invitation.schema.js';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: User.name, schema: UserSchema },
            { name: Organisation.name, schema: OrganisationSchema },
            { name: Membership.name, schema: MembershipSchema },
            { name: RegistrationSession.name, schema: RegistrationSessionSchema },
            { name: OwnerInvitation.name, schema: OwnerInvitationSchema },
        ]),
    ],
    providers: [OrganisationRegistrationService],
    exports: [OrganisationRegistrationService],
})
export class OrganisationRegistrationModule {}
