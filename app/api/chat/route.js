import { NextResponse } from 'next/server';
import { answerBeltusQuestion } from '@/lib/chatbot';

const MAX_MESSAGES = 12;
const MAX_MESSAGE_LENGTH = 4000;

export async function POST(request) {
  try {
    const body = await request.json();
    if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > MAX_MESSAGES) {
      return NextResponse.json({ error: 'Please send a valid chat message.' }, { status: 400 });
    }

    const lastUserMessage = [...body.messages].reverse().find((message) => message?.role === 'user');
    if (typeof lastUserMessage?.content !== 'string' || !lastUserMessage.content.trim()) {
      return NextResponse.json({ error: 'Please type a question before sending.' }, { status: 400 });
    }
    if (lastUserMessage.content.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json({ error: 'Please shorten your question and try again.' }, { status: 400 });
    }

    return NextResponse.json({ reply: answerBeltusQuestion(lastUserMessage.content) });
  } catch {
    return NextResponse.json({ error: 'We could not read that message. Please try again.' }, { status: 400 });
  }
}
