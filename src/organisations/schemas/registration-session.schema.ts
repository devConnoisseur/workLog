import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type RegistrationSessionDocument = HydratedDocument<RegistrationSession>;

export enum RegistrationStep {
    AWAITING_ORGANISATION_NAME = 'AWAITING_ORGANISATION_NAME',
    AWAITING_OWNER_STATUS = 'AWAITING_OWNER_STATUS',
    AWAITING_OWNER_NAME = 'AWAITING_OWNER_NAME',
    AWAITING_REGISTRANT_NAME = 'AWAITING_REGISTRANT_NAME',
    AWAITING_CONFIRMATION = 'AWAITING_CONFIRMATION',
    AWAITING_EDIT_FIELD = 'AWAITING_EDIT_FIELD',
    AWAITING_EDIT_ORGANISATION_NAME = 'AWAITING_EDIT_ORGANISATION_NAME',
    AWAITING_EDIT_OWNER_NAME = 'AWAITING_EDIT_OWNER_NAME',
    CREATING = 'CREATING',
}

@Schema({ timestamps: true, collection: 'registration_sessions' })
export class RegistrationSession {
    @Prop({ required: true, unique: true, trim: true })
    phoneNumber: string;

    @Prop({ type: String, required: true, enum: Object.values(RegistrationStep) })
    step: RegistrationStep;

    @Prop({ type: String, default: '' })
    organisationName: string;

    @Prop({ type: String, default: '' })
    ownerName: string;

    @Prop({ type: String, default: '' })
    registrantName: string;

    @Prop({ type: Boolean, default: null })
    registrantIsOwner: boolean | null;

    @Prop({ type: String, default: null })
    flowToken: string | null;

    @Prop({ required: true })
    expiresAt: Date;
}

export const RegistrationSessionSchema = SchemaFactory.createForClass(RegistrationSession);
RegistrationSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
