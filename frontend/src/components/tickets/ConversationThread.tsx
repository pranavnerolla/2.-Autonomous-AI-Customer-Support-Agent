import { useState } from "react";
import { Bot, ChevronDown, ChevronUp, FileText, ShieldAlert, User, UserCheck } from "lucide-react";
import type { Message } from "../../types";

function MessageBubble({ message }: { message: Message }) {
  const [showSources, setShowSources] = useState(false);

  if (message.sender_type === "system") {
    return (
      <div className="my-2 flex justify-center">
        <div className="rounded-full border border-slate-200 bg-slate-100 px-3.5 py-1 text-xs text-slate-600">
          {message.content}
        </div>
      </div>
    );
  }

  const isCustomer = message.sender_type === "customer";
  const isAI = message.sender_type === "ai";

  return (
    <div className={`flex gap-3 ${isCustomer ? "justify-start" : "justify-end"}`}>
      {isCustomer && (
        <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700">
          <User className="h-4 w-4" />
        </div>
      )}

      <div
        className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed shadow-xs ${
          isCustomer
            ? "border border-slate-200 bg-white text-slate-800"
            : isAI
              ? "border border-indigo-200/80 bg-indigo-50/70 text-slate-900"
              : "bg-slate-900 text-white"
        }`}
      >
        <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
          <span className={`font-semibold ${!isCustomer && !isAI ? "text-slate-100" : "text-slate-900"}`}>
            {message.sender_name}
          </span>
          {isAI && (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
              <Bot className="h-3 w-3" />
              AI Agent
            </span>
          )}
          {isAI && message.is_grounded === false && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
              <ShieldAlert className="h-3 w-3" />
              Unverified — Escalated
            </span>
          )}
          {isAI && message.confidence !== null && message.confidence !== undefined && (
            <span className="text-[11px] text-slate-500">
              Confidence {(message.confidence * 100).toFixed(0)}%
            </span>
          )}
          <span className={`ml-auto text-[11px] ${!isCustomer && !isAI ? "text-slate-400" : "text-slate-400"}`}>
            {new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
        </div>

        <p className="whitespace-pre-wrap">{message.content}</p>

        {isAI && message.sources && message.sources.length > 0 && (
          <div className="mt-3 border-t border-indigo-200/70 pt-2">
            <button
              type="button"
              onClick={() => setShowSources((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900"
            >
              <FileText className="h-3.5 w-3.5" />
              {message.sources.length} Source Reference{message.sources.length > 1 ? "s" : ""}
              {showSources ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            {showSources && (
              <div className="mt-2 space-y-2">
                {message.sources.map((src) => (
                  <div
                    key={src.chunk_id}
                    className="rounded-lg border border-indigo-100 bg-white p-2.5 text-xs text-slate-600"
                  >
                    <div className="flex items-center justify-between gap-2 font-medium text-slate-800">
                      <span>{src.document_title}</span>
                      <span className="text-[11px] text-indigo-600">
                        Match {(src.similarity * 100).toFixed(0)}%
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-3 text-[11px] text-slate-500">{src.excerpt}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {!isCustomer && (
        <div
          className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
            isAI ? "bg-indigo-600 text-white" : "bg-slate-800 text-white"
          }`}
        >
          {isAI ? <Bot className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
        </div>
      )}
    </div>
  );
}

export function ConversationThread({ messages }: { messages: Message[] }) {
  return (
    <div className="space-y-4">
      {messages.map((msg) => (
        <MessageBubble key={msg.id} message={msg} />
      ))}
    </div>
  );
}
