import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSocket } from '../../context/SocketContext';
import PresenceDot from '../Common/PresenceDot';
import './ChatPanel.css';
import { api } from '../../api';

const PAGE_SIZE = 30;
const MAX_FILES = 5;
const MAX_MB = 10;
const GROUP_GAP_MS = 5 * 60 * 1000;

const initials = (name = '?') =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';

const formatTime = (d) =>
  new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const dayKey = (d) => new Date(d).toDateString();

const dayLabel = (d) => {
  const date = new Date(d);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatSize = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const thumb = (url, width = 520) =>
  url?.includes('/upload/') ? url.replace('/upload/', `/upload/w_${width},q_auto,f_auto/`) : url;

const fileLabel = (mime = '') => {
  if (mime.includes('pdf')) return 'PDF';
  if (mime.includes('word')) return 'DOC';
  if (mime.includes('sheet') || mime.includes('excel')) return 'XLS';
  if (mime.includes('zip')) return 'ZIP';
  if (mime.includes('text')) return 'TXT';
  return 'FILE';
};

const mergeMessages = (prev, incoming) => {
  const map = new Map(prev.map((m) => [m._id, m]));
  incoming.forEach((m) => map.set(m._id, m));
  return [...map.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
};

const buildItems = (messages, meId) => {
  const items = [];

  if (!Array.isArray(messages)) {
    return items;
  }

  messages.forEach((msg, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    if (!prev || dayKey(prev.createdAt) !== dayKey(msg.createdAt)) {
      items.push({ type: 'day', key: `day-${msg._id}`, label: dayLabel(msg.createdAt) });
    }
    const sameAsPrev =
      prev &&
      prev.sender?._id === msg.sender?._id &&
      dayKey(prev.createdAt) === dayKey(msg.createdAt) &&
      new Date(msg.createdAt) - new Date(prev.createdAt) < GROUP_GAP_MS;
    const sameAsNext =
      next &&
      next.sender?._id === msg.sender?._id &&
      dayKey(next.createdAt) === dayKey(msg.createdAt) &&
      new Date(next.createdAt) - new Date(msg.createdAt) < GROUP_GAP_MS;
    items.push({
      type: 'msg',
      key: msg._id,
      msg,
      mine: msg.sender?._id === meId,
      first: !sameAsPrev,
      last: !sameAsNext,
    });
  });
  return items;
};

function Avatar({ user, size = 32, showPresence = true }) {
  return (
    <span className="tfc-avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {user?.avatar ? (
        <img src={user.avatar} alt="" />
      ) : (
        <span aria-hidden="true">{initials(user?.name)}</span>
      )}
      {showPresence && user?._id && <PresenceDot userId={user._id} size={Math.max(8, size * 0.28)} />}
    </span>
  );
}

function TypingIndicator({ names }) {
  if (!names.length) return <div className="tfc-typing" aria-hidden="true" />;
  const label =
    names.length === 1
      ? `${names[0]} is typing`
      : names.length === 2
        ? `${names[0]} and ${names[1]} are typing`
        : 'Several people are typing';
  return (
    <div className="tfc-typing" role="status" aria-live="polite">
      <span className="tfc-dots" aria-hidden="true">
        <i /><i /><i />
      </span>
      <span>{label}</span>
    </div>
  );
}

function Attachments({ items, onOpenImage }) {
  const images = items.filter((a) => a.kind === 'image');
  const files = items.filter((a) => a.kind !== 'image');
  return (
    <>
      {images.length > 0 && (
        <div className={`tfc-images n${Math.min(images.length, 4)}`}>
          {images.map((a) => (
            <button
              type="button"
              key={a.publicId || a.url}
              className="tfc-image"
              onClick={() => onOpenImage(a)}
              aria-label={`Open image ${a.name}`}
            >
              <img src={thumb(a.url)} alt={a.name} loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {files.map((a) => (
        <a
          key={a.publicId || a.url}
          className="tfc-file"
          href={a.url}
          target="_blank"
          rel="noopener noreferrer"
          download={a.name}
        >
          <span className="tfc-file-type">{fileLabel(a.mime)}</span>
          <span className="tfc-file-meta">
            <strong>{a.name}</strong>
            <small>{formatSize(a.size)}</small>
          </span>
        </a>
      ))}
    </>
  );
}

function Lightbox({ image, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="tfc-lightbox" role="dialog" aria-modal="true" aria-label={image.name} onClick={onClose}>
      <button type="button" className="tfc-lightbox-close" onClick={onClose} aria-label="Close preview">
        ×
      </button>
      <img src={thumb(image.url, 1400)} alt={image.name} onClick={(e) => e.stopPropagation()} />
      <a
        className="tfc-lightbox-open"
        href={image.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
      >
        Open original
      </a>
    </div>
  );
}

export default function ChatPanel({ projectId, me, members = [], onIncoming }) {
  const { socket, isOnline } = useSocket();

  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [text, setText] = useState('');
  const [pending, setPending] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [sending, setSending] = useState(false);
  const [typers, setTypers] = useState({});
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [lightbox, setLightbox] = useState(null);

  const listRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const stickRef = useRef(true);        
  const prevHeightRef = useRef(null);   
  const typingTimer = useRef(null);
  const dragDepth = useRef(0);
  const onIncomingRef = useRef(onIncoming);
  onIncomingRef.current = onIncoming;

  const meId = me?._id;
  const onlineCount = members.filter((m) => isOnline(m._id)).length;
  const items = useMemo(() => buildItems(messages, meId), [messages, meId]);
  const typingNames = Object.values(typers);

  const fetchPage = useCallback(
    async (before) => {
      const params = new URLSearchParams({
        limit: PAGE_SIZE,
        ...(before ? { before } : {}),
      });

      const data = await api(
        `/chat/${projectId}/messages?${params.toString()}`
      );

      return data;
    },
    [projectId]
  );

  useEffect(() => {
    let cancelled = false;
    setMessages([]);
    setLoading(true);
    setError('');
    stickRef.current = true;
    fetchPage()
      .then((data) => {
        if (cancelled) return;
        setMessages(data);
        setHasMore(data.length === PAGE_SIZE);
      })
      .catch((e) => !cancelled && setError(e.response?.data?.message || 'Could not load messages.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [fetchPage]);

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMore || !messages.length) return;
    setLoadingOlder(true);
    prevHeightRef.current = listRef.current?.scrollHeight ?? null;
    try {
      const data = await fetchPage(messages[0].createdAt);
      setHasMore(data.length === PAGE_SIZE);
      setMessages((prev) => mergeMessages(prev, data));
    } catch {
      prevHeightRef.current = null;
      setError('Could not load older messages.');
    } finally {
      setLoadingOlder(false);
    }
  }, [fetchPage, hasMore, loadingOlder, messages]);

  useEffect(() => {
    if (!socket) return undefined;

    const join = () =>
      socket.emit('project:join', projectId, (res) => {
        if (res?.error) setError('You do not have access to this chat.');
      });

    const onNew = (msg) => {
      if (msg.project !== projectId) return;
      setMessages((prev) => mergeMessages(prev, [msg]));
      setTypers((t) => {
        if (!t[msg.sender?._id]) return t;
        const next = { ...t };
        delete next[msg.sender._id];
        return next;
      });
      if (msg.sender?._id !== meId) onIncomingRef.current?.(msg);
      else stickRef.current = true; 
    };

    const onTyping = ({ userId, name, isTyping }) =>
      setTypers((t) => {
        const next = { ...t };
        if (isTyping) next[userId] = name;
        else delete next[userId];
        return next;
      });

    const onReconnect = async () => {
      join();
      try {
        const latest = await fetchPage();
        setMessages((prev) => mergeMessages(prev, latest));
      } catch {
      }
    };

    join();
    socket.on('message:new', onNew);
    socket.on('typing', onTyping);
    socket.io.on('reconnect', onReconnect);

    return () => {
      socket.emit('project:leave', projectId);
      socket.off('message:new', onNew);
      socket.off('typing', onTyping);
      socket.io.off('reconnect', onReconnect);
      setTypers({});
    };
  }, [socket, projectId, meId, fetchPage]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (prevHeightRef.current != null) {
      el.scrollTop = el.scrollHeight - prevHeightRef.current; // keep place after prepending
      prevHeightRef.current = null;
    } else if (stickRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, typingNames.length]);

  const onScroll = (e) => {
    const el = e.currentTarget;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (el.scrollTop < 40) loadOlder();
  };

  const uploadFiles = async (fileList) => {
    const files = [...fileList];
    if (!files.length) return;
    if (pending.length + files.length > MAX_FILES) {
      setError(`You can attach up to ${MAX_FILES} files per message.`);
      return;
    }
    const tooBig = files.find((f) => f.size > MAX_MB * 1024 * 1024);
    if (tooBig) {
      setError(`"${tooBig.name}" is larger than ${MAX_MB} MB.`);
      return;
    }

    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    setError('');
    setUploading(true);
    setProgress(0);
    try {
      const data = await api(`/chat/${projectId}/upload`, {
        method: 'POST',
        body: fd,
      });
      setPending((p) => [...p, ...data.attachments]);
    } catch (e) {
      setError(e.response?.data?.message || 'Upload failed. Try again.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removePending = (publicId) => setPending((p) => p.filter((a) => a.publicId !== publicId));

  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  const onDragEnter = (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };
  const onDragLeave = (e) => {
    if (!hasFiles(e)) return;
    dragDepth.current -= 1;
    if (dragDepth.current <= 0) {
      dragDepth.current = 0;
      setDragging(false);
    }
  };
  const onDrop = (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    uploadFiles(e.dataTransfer.files);
  };

  const onPaste = (e) => {
    if (e.clipboardData?.files?.length) {
      e.preventDefault();
      uploadFiles(e.clipboardData.files);
    }
  };

  const stopTyping = () => {
    clearTimeout(typingTimer.current);
    socket?.emit('typing', { projectId, isTyping: false });
  };

  const send = () => {
    if (sending || uploading || !socket) return;
    if (!text.trim() && !pending.length) return;
    setSending(true);
    setError('');
    if (!socket.connected) {
      setError('Socket is disconnected. Please check your connection.');
      return;
    }
    socket.emit('message:send', { projectId, text, attachments: pending }, (res) => {
      setSending(false);
      if (res?.error) {
        setError(res.error);
        return;
      }
      setText('');
      setPending([]);
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      textareaRef.current?.focus();
    });
    stopTyping();
  };

  const onChange = (e) => {
    const el = e.target;
    setText(el.value);
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;

    socket?.emit('typing', { projectId, isTyping: true });
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(
      () => socket?.emit('typing', { projectId, isTyping: false }),
      1500
    );
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  useEffect(() => () => clearTimeout(typingTimer.current), []);

  const canSend = !sending && !uploading && (text.trim() || pending.length);
  const shownMembers = members.slice(0, 5);
  const extraMembers = members.length - shownMembers.length;

  return (
    <section
      className={`tfc ${dragging ? 'is-dragging' : ''}`}
      onDragEnter={onDragEnter}
      onDragOver={(e) => hasFiles(e) && e.preventDefault()}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      aria-label="Project chat"
    >
      <header className="tfc-head">
        <div className="tfc-head-text">
          <h3>Team chat</h3>
          <p>
            <span className={`tfc-live ${onlineCount ? 'on' : ''}`} aria-hidden="true" />
            {onlineCount} of {members.length} online
          </p>
        </div>
        <div className="tfc-stack" aria-label="Project members">
          {shownMembers.map((m) => (
            <Avatar key={m._id} user={m} size={30} />
          ))}
          {extraMembers > 0 && <span className="tfc-more">+{extraMembers}</span>}
        </div>
      </header>

      <div className="tfc-list" ref={listRef} onScroll={onScroll} role="log" aria-live="polite">
        {loadingOlder && <div className="tfc-older">Loading earlier messages…</div>}
        {!hasMore && !loading && messages.length > 0 && (
          <div className="tfc-older">Start of the conversation</div>
        )}

        {loading && (
          <div className="tfc-skeletons" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`tfc-skel ${i % 2 ? 'right' : ''}`} />
            ))}
          </div>
        )}

        {!loading && messages.length === 0 && !error && (
          <div className="tfc-empty">
            <strong>No messages yet</strong>
            <span>Send the first message, or drop a file here to share it with the team.</span>
          </div>
        )}

        {items.map((it) =>
          it.type === 'day' ? (
            <div className="tfc-day" key={it.key}>
              <span>{it.label}</span>
            </div>
          ) : (
            <div
              key={it.key}
              className={`tfc-row ${it.mine ? 'mine' : ''} ${it.first ? 'first' : ''} ${it.last ? 'last' : ''}`}
            >
              {!it.mine && (
                <div className="tfc-gutter">{<Avatar user={it.msg.sender} size={32} />}</div>
              )}
              <div className="tfc-bubble-wrap">
                <div className="tfc-bubble">
                  {it.msg.text && <p>{it.msg.text}</p>}
                  {it.msg.attachments?.length > 0 && (
                    <Attachments items={it.msg.attachments} onOpenImage={setLightbox} />
                  )}
                </div>
                <time dateTime={it.msg.createdAt}>
                  {formatTime(it.msg.createdAt)}
                </time>
              </div>
            </div>
          )
        )}
      </div>

      <TypingIndicator names={typingNames} />

      <footer className="tfc-composer">
        {error && (
          <div className="tfc-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} aria-label="Dismiss message">
              ×
            </button>
          </div>
        )}

        {(pending.length > 0 || uploading) && (
          <div className="tfc-pending">
            {pending.map((a) => (
              <div className="tfc-chip" key={a.publicId}>
                {a.kind === 'image' ? (
                  <img src={thumb(a.url, 96)} alt="" />
                ) : (
                  <span className="tfc-chip-type">{fileLabel(a.mime)}</span>
                )}
                <span className="tfc-chip-name">{a.name}</span>
                <button type="button" onClick={() => removePending(a.publicId)} aria-label={`Remove ${a.name}`}>
                  ×
                </button>
              </div>
            ))}
            {uploading && (
              <div className="tfc-chip uploading">
                <span className="tfc-chip-name">Uploading…</span>
              </div>
            )}
          </div>
        )}

        <div className="tfc-inputbar">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            onChange={(e) => uploadFiles(e.target.files)}
            accept="image/*,.pdf,.txt,.zip,.doc,.docx,.xls,.xlsx"
          />
          <button
            type="button"
            className="tfc-icon-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading || pending.length >= MAX_FILES}
            aria-label="Attach files"
            title="Attach files"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 11.5l-8.6 8.6a5.5 5.5 0 01-7.8-7.8l8.6-8.6a3.7 3.7 0 015.2 5.2l-8.6 8.6a1.8 1.8 0 01-2.6-2.6l7.9-7.9" />
            </svg>
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={onChange}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onBlur={stopTyping}
            placeholder="Write a message"
            maxLength={2000}
            aria-label="Message"
          />

          <button type="button" className="tfc-send" onClick={send} disabled={!canSend} aria-label="Send message">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="M3.4 20.4l17.5-7.5a1 1 0 000-1.8L3.4 3.6a1 1 0 00-1.4 1.2L4 11l9 1-9 1-2 6.2a1 1 0 001.4 1.2z" />
            </svg>
          </button>
        </div>
        <small className="tfc-hint">Enter to send · Shift+Enter for a new line</small>
      </footer>

      {dragging && (
        <div className="tfc-drop" aria-hidden="true">
          <strong>Drop to attach</strong>
          <span>Images, PDFs, docs and zips up to {MAX_MB} MB</span>
        </div>
      )}

      {lightbox && <Lightbox image={lightbox} onClose={() => setLightbox(null)} />}
    </section>
  );
}