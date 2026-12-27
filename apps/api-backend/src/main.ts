import * as dotenv from 'dotenv';
dotenv.config();

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  
  // Enable CORS so your mobile app/browser doesn't get blocked
  app.enableCors();
  
  await app.listen(3000);
  console.log(`🚀 AgriFlow Backend is running on: http://localhost:3000`);
}
bootstrap();