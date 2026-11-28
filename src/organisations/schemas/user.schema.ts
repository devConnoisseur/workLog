import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true, collection: 'users' })
export class User {
    @Prop({ required: true, unique: true, trim: true })
    phoneNumber: string;

    @Prop({ required: true, trim: true, maxlength: 80 })
    fullName: string;
}

export const UserSchema = SchemaFactory.createForClass(User);
