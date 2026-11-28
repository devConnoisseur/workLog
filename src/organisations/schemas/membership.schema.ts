import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types, HydratedDocument } from 'mongoose';
import { User } from './user.schema.js';
import { Organisation } from './organisation.schema.js';

export type MembershipDocument = HydratedDocument<Membership>;

export enum MembershipRole {
    OWNER = 'OWNER',
    ADMIN = 'ADMIN',
    MEMBER = 'MEMBER',
}

export enum MembershipStatus {
    ACTIVE = 'ACTIVE',
    PENDING = 'PENDING',
    SUSPENDED = 'SUSPENDED',
}

@Schema({ timestamps: true, collection: 'memberships' })
export class Membership {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
    userId: Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: Organisation.name, required: true })
    organisationId: Types.ObjectId;

    @Prop({ type: String, required: true, enum: Object.values(MembershipRole) })
    role: MembershipRole;

    @Prop({
        type: String,
        required: true,
        enum: Object.values(MembershipStatus),
        default: MembershipStatus.ACTIVE,
    })
    status: MembershipStatus;
}

export const MembershipSchema = SchemaFactory.createForClass(Membership);
MembershipSchema.index({ userId: 1, organisationId: 1 }, { unique: true });
MembershipSchema.index({ organisationId: 1, status: 1 });
