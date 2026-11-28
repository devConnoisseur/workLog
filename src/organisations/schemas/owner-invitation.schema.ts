import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types, HydratedDocument } from 'mongoose';
import { Organisation } from './organisation.schema.js';
import { User } from './user.schema.js';

export type OwnerInvitationDocument = HydratedDocument<OwnerInvitation>;

export enum OwnerInvitationStatus {
    PENDING = 'PENDING',
    AWAITING_OWNER_NAME = 'AWAITING_OWNER_NAME',
    ACCEPTED = 'ACCEPTED',
    EXPIRED = 'EXPIRED',
    REVOKED = 'REVOKED',
}

@Schema({ timestamps: true, collection: 'owner_invitations' })
export class OwnerInvitation {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: Organisation.name, required: true, index: true })
    organisationId: Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
    createdBy: Types.ObjectId;

    @Prop({ required: true, unique: true, select: false })
    tokenHash: string;

    @Prop({ type: String, required: true, enum: Object.values(OwnerInvitationStatus), default: OwnerInvitationStatus.PENDING })
    status: OwnerInvitationStatus;

    @Prop({ type: String, default: null })
    acceptedByPhone: string | null;

    @Prop({ type: String, default: null })
    ownerName: string | null;

    @Prop({ required: true, index: true })
    expiresAt: Date;

    @Prop({ type: Date, default: null })
    acceptedAt: Date | null;
}

export const OwnerInvitationSchema = SchemaFactory.createForClass(OwnerInvitation);
OwnerInvitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });
OwnerInvitationSchema.index({ acceptedByPhone: 1, status: 1 });
