'use client';

import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Message, useAppStore } from '@/stores/useAppStore';
import { api } from '@/lib/api';

interface Props {
  msg: Message;
  channelId: string;
  onReply?: (msg: Message) => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🎉', '🙏'];

export default function MessageItem({ msg, channelId, onReply }: Props) {
  const { me, addReaction, removeReaction, softDeleteMessage } = useAppStore();
  const [showActions, setShowActions] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isDeleted = !!msg.deleted_at;
  const isOwn = msg.user_id === me?.id;
  const displayName = msg.user?.display_name ?? msg.user?.username ?? msg.display_name ?? msg.username ?? '…';
  const initial = displayName.charAt(0).toUpperCase();
  const time = new Date(msg.created_at).toLocaleTimeString('ja-JP', {
    hour: '2-digit',
    minute: '2-digit',
  });

  async function toggleReaction(emoji: string) {
    const existing = msg.reactions?.find((r) => r.emoji === emoji);
    if (existing?.reacted) {
      removeReaction(channelId, msg.id, emoji);
      await api.delete(`/messages/${msg.id}/reactions/${encodeURIComponent(emoji)}`).catch(() => {
        addReaction(channelId, msg.id, emoji);
      });
    } else {
      addReaction(channelId, msg.id, emoji);
      await api.post(`/messages/${msg.id}/reactions`, { emoji }).catch(() => {
        removeReaction(channelId, msg.id, emoji);
      });
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setDeleteError(false);
    try {
      await api.delete(`/channels/${channelId}/messages/${msg.id}`);
      softDeleteMessage(channelId, msg.id);
    } catch {
      setDeleteError(true);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="group flex gap-3 px-4 py-1.5 hover:bg-gray-800/50 rounded"
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
    >
      <div className="flex-shrink-0 w-9 h-9 rounded-full bg-indigo-700 flex items-center justify-center text-xs font-bold text-white mt-0.5">
        {msg.user?.avatar_url ? (
          // 外部URLのアバターで寸法が不定のため、next/image ではなく <img> を使う
          // eslint-disable-next-line @next/next/no-img-element
          <img src={msg.user.avatar_url} alt={displayName} className="w-full h-full rounded-full object-cover" />
        ) : (
          initial
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="font-semibold text-sm text-white">{displayName}</span>
          <span className="text-xs text-gray-500">{time}</span>
          {msg.edited_at && !isDeleted && (
            <span className="text-xs text-gray-600">(編集済み)</span>
          )}
        </div>

        {isDeleted ? (
          <p className="text-sm text-gray-600 italic">このメッセージは削除されました</p>
        ) : (
          <div className="prose prose-sm prose-invert max-w-none break-words
            [&_p]:my-0.5 [&_ul]:my-1 [&_ol]:my-1 [&_li]:my-0
            [&_code]:bg-gray-700 [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-indigo-300 [&_code]:text-xs
            [&_pre]:bg-gray-900 [&_pre]:rounded-lg [&_pre]:p-3 [&_pre]:overflow-x-auto [&_pre_code]:bg-transparent [&_pre_code]:p-0
            [&_blockquote]:border-l-2 [&_blockquote]:border-gray-600 [&_blockquote]:pl-3 [&_blockquote]:text-gray-400
            [&_a]:text-indigo-400 [&_a]:underline [&_strong]:text-white">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ href, children }) => {
                  if (href?.startsWith('#mention-')) {
                    const name = decodeURIComponent(href.slice(9));
                    return (
                      <span className="text-indigo-400 font-semibold bg-indigo-500/20 rounded px-1 py-0.5">
                        @{name}
                      </span>
                    );
                  }
                  return (
                    <a href={href} className="text-indigo-400 underline" target="_blank" rel="noopener noreferrer">
                      {children}
                    </a>
                  );
                },
              }}
            >
              {msg.content.replace(/(?<!\[)@([\w぀-鿿一-鿿]+)/g, '[@$1](#mention-$1)')}
            </ReactMarkdown>
          </div>
        )}

        {deleteError && (
          <p role="alert" className="text-xs text-red-400">削除できませんでした</p>
        )}

        {/* 添付ファイル */}
        {!isDeleted && msg.attachments && msg.attachments.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-2">
            {msg.attachments.map((a) =>
              a.file_type.startsWith('image/') ? (
                // 添付画像は外部S3のURLで寸法が不定のため、next/image ではなく <img> を使う
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={a.id}
                  src={a.url}
                  alt="attachment"
                  className="max-h-48 rounded border border-gray-700"
                />
              ) : a.file_type.startsWith('video/') ? (
                <video
                  key={a.id}
                  src={a.url}
                  controls
                  preload="metadata"
                  className="max-h-64 max-w-full rounded border border-gray-700"
                />
              ) : (
                <a
                  key={a.id}
                  href={a.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-indigo-400 hover:underline"
                >
                  📎 ファイルを開く
                </a>
              )
            )}
          </div>
        )}

        {/* リアクション */}
        {!isDeleted && msg.reactions && msg.reactions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {msg.reactions.map((r) => (
              <button
                key={r.emoji}
                onClick={() => toggleReaction(r.emoji)}
                className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border transition-colors ${
                  r.reacted
                    ? 'bg-indigo-900 border-indigo-600 text-indigo-200'
                    : 'bg-gray-800 border-gray-700 text-gray-400 hover:border-gray-500'
                }`}
              >
                {r.emoji} {r.count}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 削除済みでも返信は開けるようにする */}
      {showActions && isDeleted && onReply && (
        <div className="flex items-start flex-shrink-0">
          <button
            onClick={() => onReply(msg)}
            className="text-xs text-gray-500 hover:text-white px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700"
          >
            返信を見る
          </button>
        </div>
      )}

      {/* ホバーアクション */}
      {showActions && !isDeleted && (
        <div className="flex items-start gap-1 flex-shrink-0">
          {QUICK_EMOJIS.map((e) => (
            <button
              key={e}
              onClick={() => toggleReaction(e)}
              className="text-sm hover:scale-125 transition-transform"
            >
              {e}
            </button>
          ))}
          {onReply && (
            <button
              onClick={() => onReply(msg)}
              className="ml-1 text-xs text-gray-500 hover:text-white px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700"
            >
              返信
            </button>
          )}
          {isOwn && (
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="text-xs text-gray-500 hover:text-red-400 px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-50"
            >
              削除
            </button>
          )}
        </div>
      )}
    </div>
  );
}
