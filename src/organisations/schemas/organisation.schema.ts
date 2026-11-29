import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types, HydratedDocument } from 'mongoose';
import { User } from './user.schema.js';

export type OrganisationDocument = HydratedDocument<Organisation>;

export enum OrganisationStatus {
    ACTIVE = 'ACTIVE',
    SUSPENDED = 'SUSPENDED',
}

@Schema({ timestamps: true, collection: 'organisations' })
export class Organisation {
    @Prop({ required: true, trim: true, maxlength: 100 })
    name: string;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
    createdBy: Types.ObjectId;

    @Prop({
        type: String,
        required: true,
        enum: Object.values(OrganisationStatus),
        default: OrganisationStatus.ACTIVE,
    })
    status: OrganisationStatus;
}

export const OrganisationSchema = SchemaFactory.createForClass(Organisation);
OrganisationSchema.index({ createdBy: 1, createdAt: -1 });
