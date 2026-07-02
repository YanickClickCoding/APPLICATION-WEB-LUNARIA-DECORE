import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type BlogPostDocument = BlogPost & Document;

@Schema({ timestamps: true })
export class BlogPost {
  @Prop({ required: true }) title: string;
  @Prop({ required: true, unique: true }) slug: string;
  @Prop() excerpt: string;
  @Prop({ required: true }) content: string;
  @Prop() coverImage: string;
  @Prop([String]) tags: string[];
  @Prop({ default: false }) isPublished: boolean;
  @Prop() publishedAt: Date;
}

export const BlogPostSchema = SchemaFactory.createForClass(BlogPost);
BlogPostSchema.index({ title: 'text', excerpt: 'text', content: 'text' });
BlogPostSchema.index({ isPublished: 1, publishedAt: -1 });
