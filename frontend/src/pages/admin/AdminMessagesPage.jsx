import { useEffect, useState } from 'react';
import { Mail, Trash2, Clock, User, AlertCircle, CheckCircle2, Inbox } from 'lucide-react';
import { api } from '../../services/api';
import AdminLayout from '../../components/AdminLayout';

export default function AdminMessagesPage() {
  const [messages, setMessages] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadMessages = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getContactMessages();
      setMessages(data);
      setSelected((prev) => {
        if (!prev) return data[0] || null;
        return data.find((m) => m.id === prev.id) || data[0] || null;
      });
    } catch (err) {
      setError(err.message || 'Failed to load contact messages');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMessages();
  }, []);

  const handleDelete = async (msg) => {
    setError('');
    setNotice('');
    if (!window.confirm(`Delete message "${msg.subject}" from ${msg.name}?`)) {
      return;
    }
    try {
      await api.deleteContactMessage(msg.id);
      setNotice('Message deleted successfully.');
      await loadMessages();
    } catch (err) {
      setError(err.message || 'Failed to delete message');
    }
  };

  return (
    <AdminLayout title="Contact Messages">
      {notice && (
        <div className="mb-5 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="mb-5 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="h-64 bg-white border border-stone-200 rounded-xl animate-pulse" />
      ) : messages.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-xl p-12 text-center">
          <Inbox className="w-10 h-10 text-stone-400 mx-auto mb-3" />
          <p className="font-medium text-slate-900">No contact messages yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Messages submitted from the public Contact page will appear here.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          {/* Message List */}
          <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-200 bg-stone-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
              Inbox ({messages.length})
            </div>
            <div className="divide-y divide-stone-200 max-h-[600px] overflow-y-auto">
              {messages.map((msg) => {
                const isSelected = selected?.id === msg.id;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => setSelected(msg)}
                    className={`w-full text-left p-4 transition-colors ${
                      isSelected ? 'bg-stone-100' : 'hover:bg-stone-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <p className="font-semibold text-sm text-slate-900 truncate">{msg.subject}</p>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {msg.created_date?.split(' ')[0]}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 truncate">{msg.name} &middot; {msg.email}</p>
                    <p className="text-xs text-slate-500 line-clamp-2 mt-1">{msg.message}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Message Reader */}
          <div className="lg:col-span-3">
            {selected ? (
              <div className="bg-white border border-stone-200 rounded-xl shadow-sm p-6 space-y-5">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-stone-200">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">{selected.subject}</h2>
                    <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3.5 h-3.5 text-slate-400" /> {selected.name}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5 text-slate-400" /> {selected.email}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-400" /> {selected.created_date}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(selected)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-medium hover:bg-red-50 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>

                <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap bg-stone-50 border border-stone-200 rounded-lg p-5 min-h-[160px]">
                  {selected.message}
                </div>

                <div className="pt-2">
                  <a
                    href={`mailto:${selected.email}?subject=${encodeURIComponent(`Re: ${selected.subject}`)}`}
                    className="btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium"
                  >
                    <Mail className="w-4 h-4" /> Reply via Email
                  </a>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-stone-200 rounded-xl p-10 text-center text-sm text-slate-500">
                Select a message from the inbox to read its contents.
              </div>
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
