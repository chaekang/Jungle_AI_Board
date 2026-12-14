import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { IsString } from 'class-validator';

export class ChatDto {
  @IsString()
  message: string;
}

@Controller(['', 'demo'])
export class DemoController {
  @Get('hello')
  hello() {
    return { message: 'GET 요청이 정상적으로 동작합니다.' };
  }

  @Post('chat')
  @HttpCode(200)
  chat(@Body() request: ChatDto) {
    return { answer: `Echo: ${request.message}` };
  }
}
