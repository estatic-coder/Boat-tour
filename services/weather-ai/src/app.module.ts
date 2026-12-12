import { Module } from '@nestjs/common';
import { WeatherAiController } from './weather-ai.controller.js';
import { WeatherAiService } from './weather-ai.service.js';

@Module({
  controllers: [WeatherAiController],
  providers: [WeatherAiService],
})
export class AppModule {}
