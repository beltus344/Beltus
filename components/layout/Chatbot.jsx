'use client';

import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import Link from 'next/link';
import { LoaderCircle, Send, X } from 'lucide-react';

const welcome = {
  role: 'assistant',
  content: 'Hi! I’m the Beltus website assistant. Ask me about our services, project process, careers, portfolio blueprints, or how to contact us.',
};

function renderReply(content) {
  return content.split(/(\+91\s?94775\s?42637|\[[^\]]+\]\(\/[A-Za-z0-9/_#-]+\))/g).map((part, index) => {
    const markdownLink = part.match(/^\[([^\]]+)\]\((\/[A-Za-z0-9/_#-]+)\)$/);
    if (markdownLink) {
      return (
        <Link key={`link-${index}`} href={markdownLink[2]} className="font-semibold underline decoration-current underline-offset-2">
          {markdownLink[1]}
        </Link>
      );
    }
    if (part.replace(/\s/g, '') !== '+919477542637') return part;
    return (
      <a
        key={`phone-${index}`}
        href="tel:+919477542637"
        className="font-semibold underline decoration-current underline-offset-2"
        aria-label="Call Beltus at plus 91 94775 42637"
      >
        {part}
      </a>
    );
  });
}

export default function Chatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([welcome]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [greetingVisible, setGreetingVisible] = useState(false);
  const greetingDismissed = useRef(false);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const showGreeting = () => {
      if (!greetingDismissed.current) setGreetingVisible(true);
    };
    const intro = document.querySelector('[data-home-loading-intro]');
    if (!intro) {
      const timer = window.setTimeout(showGreeting, 1400);
      return () => window.clearTimeout(timer);
    }

    const observer = new MutationObserver(() => {
      if (intro.isConnected) return;
      observer.disconnect();
      showGreeting();
    });
    observer.observe(document.getElementById('main') || document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!greetingVisible) return;
    const timer = window.setTimeout(() => setGreetingVisible(false), 6000);
    return () => window.clearTimeout(timer);
  }, [greetingVisible]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function submit(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || loading) return;

    const next = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setDraft('');
    setError('');
    setLoading(true);

    try {
      const { data } = await axios.post('/api/chat', { messages: next.slice(1).slice(-12) }, { withCredentials: true });
      setMessages((current) => [...current, { role: 'assistant', content: data.reply }]);
    } catch (requestError) {
      setError(requestError.response?.data?.error || requestError.message || 'The assistant is unavailable. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function dismissGreeting() {
    greetingDismissed.current = true;
    setGreetingVisible(false);
  }

  function openChat() {
    dismissGreeting();
    setOpen(true);
  }

  return (
    <div className="site-chat fixed z-[70]">
      {open ? (
        <section
          aria-label="Beltus AI chat"
          className="site-chat-panel mb-3 flex min-h-0 flex-col overflow-hidden rounded-3xl border border-ink-900/10 bg-white shadow-[0_24px_90px_-28px_rgba(23,21,19,0.42)]"
        >
          <header className="flex shrink-0 items-center justify-between gap-2 bg-ink-950 px-3 py-2 text-white sm:px-5 sm:py-4">
            <div className="flex items-center gap-3">
              <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-electric-500 ring-2 ring-white/20">
                <img src="/chat-avatar.jpg" alt="Beltus AI assistant" className="h-full w-full object-cover" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-white">Beltus Website Assistant</h2>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-mist-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X size={18} />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-mist-50/70 px-4 py-5" aria-live="polite">
            {messages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <p
                  className={`max-w-[86%] whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl px-4 py-3 text-[13px] leading-relaxed ${
                    message.role === 'user'
                      ? 'rounded-br-md bg-electric-500 text-white'
                      : 'rounded-bl-md border border-ink-900/[0.07] bg-white text-ink-800 shadow-sm'
                  }`}
                >
                  {message.role === 'assistant' ? renderReply(message.content) : message.content}
                </p>
              </div>
            ))}
            {loading ? (
              <div className="flex items-center gap-2 text-[12px] text-mist-500" role="status">
                <LoaderCircle className="animate-spin text-electric-600" size={15} />
                Thinking…
              </div>
            ) : null}
            {error ? (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
                {error}
              </p>
            ) : null}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={submit} className="shrink-0 border-t border-ink-900/[0.08] bg-white p-2 sm:p-3">
            <label htmlFor="beltus-chat-message" className="sr-only">Message the AI assistant</label>
            <div className="flex items-end gap-2 rounded-2xl border border-ink-900/10 bg-mist-50 p-2 focus-within:border-electric-500/50 focus-within:ring-2 focus-within:ring-electric-500/10">
              <textarea
                ref={inputRef}
                id="beltus-chat-message"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                maxLength={4000}
                rows={1}
                placeholder="Type your message…"
                className="max-h-28 min-h-10 min-w-0 flex-1 resize-y bg-transparent px-2 py-2 text-[13px] text-ink-900 outline-none placeholder:text-mist-400"
              />
              <button
                type="submit"
                disabled={!draft.trim() || loading}
                aria-label="Send message"
                className="mb-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-electric-500 text-white transition hover:bg-electric-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send size={15} />
              </button>
            </div>
            <p className="px-1 pt-2 text-center text-[10px] text-mist-400">I can help with Beltus website information. I can’t answer unrelated questions.</p>
          </form>
        </section>
      ) : greetingVisible ? (
        <aside className="site-chat-greeting absolute bottom-[calc(100%+12px)] right-0 overflow-y-auto overscroll-contain rounded-2xl border border-ink-900/10 bg-white p-4 shadow-[0_18px_60px_-20px_rgba(23,21,19,0.32)]">
          <button
            type="button"
            onClick={dismissGreeting}
            aria-label="Dismiss welcome message"
            className="absolute right-2 top-2 rounded-full p-1.5 text-mist-400 transition hover:bg-mist-100 hover:text-ink-900"
          >
            <X size={14} />
          </button>
          <div className="flex items-start gap-3 pr-4">
            <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full ring-2 ring-electric-500/15">
              <img src="/chat-avatar.jpg" alt="" aria-hidden="true" className="h-full w-full object-cover" />
            </span>
            <div>
              <p className="text-[13px] font-semibold text-ink-900">Welcome to Beltus!</p>
              <p className="mt-1 text-[12px] leading-relaxed text-mist-500">
                Looking for a website, better SEO, digital marketing, or custom software? I’m here to help.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openChat}
            className="ml-[52px] mt-3 inline-flex items-center rounded-full bg-electric-500 px-3.5 py-2 text-[11.5px] font-semibold text-white transition hover:bg-electric-600"
          >
            Start a chat
          </button>
        </aside>
      ) : null}

      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openChat())}
        aria-label={open ? 'Close AI chat' : 'Chat with Beltus AI'}
        aria-expanded={open}
        className="ml-auto flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-electric-500 text-white shadow-[0_12px_35px_-10px_rgba(232,131,78,0.72)] transition hover:-translate-y-0.5 hover:scale-105 focus-visible:outline-offset-4"
      >
        {open ? <X size={22} /> : <img src="/chat-avatar.jpg" alt="" aria-hidden="true" className="h-full w-full object-cover" />}
      </button>
    </div>
  );
}
