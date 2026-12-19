import { useState } from 'react';
import { API_URL } from './api';

interface HistoryItem {
    id: number;
    upload_id: number | null;
    role: string;
    text: string;
    created_at: string;
}

interface HistoryThread {
    upload_id: number | null;
    title: string;
    lastUpdated: string;
    messages: HistoryItem[];
}

interface DashboardProps {
    token?: string | null;
    guestId?: string;
    isGuest?: boolean;
    userEmail: string;
    darkMode: boolean;
    toggleDarkMode: () => void;
    onLogout: () => void;
    onShowProfile?: () => void;
}

export default function Dashboard({ token, guestId, isGuest, userEmail, darkMode, toggleDarkMode, onLogout, onShowProfile }: DashboardProps) {
    const [file, setFile] = useState<File | null>(null);
    const [question, setQuestion] = useState('');
    const [aiResponse, setAiResponse] = useState('');
    const [status, setStatus] = useState('');
    const [uploadMessage, setUploadMessage] = useState('');
    const [viewMode, setViewMode] = useState<'main' | 'history'>('main');
    const [historyThreads, setHistoryThreads] = useState<HistoryThread[]>([]);
    const [selectedThread, setSelectedThread] = useState<HistoryThread | null>(null);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [historyError, setHistoryError] = useState('');
    const [sidebarOpen, setSidebarOpen] = useState(false);

    const getAuthHeaders = (): Record<string, string> =>
        token ? { Authorization: `Bearer ${token}` } : {};
    const getGuestHeaders = (): Record<string, string> => {
        const id = guestId || (typeof window !== 'undefined' ? window.localStorage.getItem('rag_guest_id') : null);
        return id ? { 'X-Guest-Id': id } : {};
    };

    const handleUpload = async () => {
        if (!file) {
            setStatus('Select a file before uploading.');
            return;
        }

        setStatus('Uploading file...');
        const formData = new FormData();
        formData.append('file', file);

        try {
            const response = await fetch(`${API_URL}/upload`, {
                method: 'POST',
                body: formData,
                headers: {
                    ...getAuthHeaders(),
                    ...getGuestHeaders(),
                },
            });

            const data = await response.json();
            setUploadMessage(data.message || 'Upload completed.');
            setStatus(response.ok ? 'File uploaded successfully.' : 'Upload failed.');
        } catch (error) {
            console.error(error);
            setStatus('Upload failed. Check the backend and try again.');
        }
    };

    const handleAsk = async () => {
        if (!question.trim()) {
            setStatus('Enter a question first.');
            return;
        }

        setStatus('Sending question...');

        try {
            const response = await fetch(`${API_URL}/ask`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...getAuthHeaders(),
                    ...getGuestHeaders(),
                },
                body: JSON.stringify({ question }),
            });

            const data = await response.json();
            setAiResponse(data.answer ?? JSON.stringify(data));
            setStatus(response.ok ? 'Response received.' : 'Request failed.');
        } catch (error) {
            console.error(error);
            setStatus('Request failed. Check the backend and try again.');
        }
    };

    const fetchHistory = async () => {
        setLoadingHistory(true);
        setHistoryError('');
        setHistoryThreads([]);
        setSelectedThread(null);
        setViewMode('history');

        try {
            const response = await fetch(`${API_URL}/history`, {
                method: 'GET',
                headers: getAuthHeaders(),
            });
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.detail || 'Failed to load history.');
            }

            const items: HistoryItem[] = data.history ?? [];
            const groups = items.reduce((acc: Record<string, HistoryItem[]>, item) => {
                const key = String(item.upload_id ?? 'none');
                if (!acc[key]) acc[key] = [];
                acc[key].push(item);
                return acc;
            }, {});

            const threads = Object.values(groups)
                .map((messages) => {
                    const sorted = [...messages].sort(
                        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
                    );
                    if (sorted.length === 0) return undefined;
                    const firstMessage = sorted[0]!;
                    const firstUserText = sorted.find((message) => message.role === 'user')?.text;
                    const title = (firstUserText || firstMessage.text || 'Conversation').slice(0, 45);
                    return {
                        upload_id: firstMessage.upload_id,
                        title: title.length > 45 ? `${title}...` : title,
                        lastUpdated: sorted[sorted.length - 1]!.created_at,
                        messages: sorted,
                    };
                })
                .filter((thread): thread is HistoryThread => thread !== undefined);

            threads.sort(
                (a, b) =>
                    new Date(b.lastUpdated).getTime() - new Date(a.lastUpdated).getTime()
            );

            setHistoryThreads(threads);
            if (threads.length > 0) {
                setSelectedThread(threads[0]!);
            }
        } catch (error) {
            console.error(error);
            setHistoryError((error as Error).message);
        } finally {
            setLoadingHistory(false);
        }
    };

    const handleThreadSelect = (thread: HistoryThread) => {
        setSelectedThread(thread);
    };

    return (
        <main className="min-h-screen bg-slate-100 text-slate-950 px-4 py-10 sm:px-6 lg:px-12 dark:bg-black dark:text-slate-50">
            <div className="mx-auto max-w-screen-2xl">
                <div className="mb-6 flex items-center justify-between">
                    <button
                        type="button"
                        onClick={() => setSidebarOpen((value) => !value)}
                        className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-50 dark:hover:bg-slate-800"
                        aria-label="Toggle menu"
                    >
                        <span className="sr-only">Toggle menu</span>
                        <div className="flex h-5 w-5 flex-col justify-between">
                            <span className="block h-0.5 w-full bg-current" />
                            <span className="block h-0.5 w-full bg-current" />
                            <span className="block h-0.5 w-full bg-current" />
                        </div>
                    </button>
                    <div className="text-sm text-slate-600 dark:text-slate-400">
                        {isGuest ? 'Guest mode' : `Signed in as ${userEmail}`}
                    </div>
                </div>

                <div className="relative">
                    <aside className={`fixed inset-y-0 left-0 z-50 w-80 transform overflow-y-auto border-r border-slate-200 bg-white p-6 shadow-lg shadow-slate-200/40 transition duration-300 dark:border-slate-900 dark:bg-black ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
                        <div className="mb-8 flex items-center justify-between gap-4">
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-[0.35em] text-slate-500 dark:text-slate-400">Workspace</p>
                                <h2 className="mt-3 text-2xl font-semibold uppercase tracking-[0.25em] text-black dark:text-slate-50">Dashboard</h2>
                                {isGuest && (
                                    <p className="mt-2 text-xs font-semibold uppercase tracking-[0.35em] text-rose-500 dark:text-rose-400">
                                        Guest mode — 8 AI requests total
                                    </p>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => setSidebarOpen(false)}
                                className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-slate-900 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50 dark:hover:bg-slate-800"
                                aria-label="Close menu"
                            >
                                ×
                            </button>
                        </div>
                        <button
                            type="button"
                            className="inline-flex w-full items-center justify-center rounded-2xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
                        >
                            Upload File
                        </button>
                        <nav className="mt-8 space-y-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                            {!isGuest && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        fetchHistory();
                                        setSidebarOpen(false);
                                    }}
                                    className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition ${viewMode === 'history'
                                        ? 'bg-slate-100 text-slate-950 dark:bg-slate-900 dark:text-slate-50'
                                        : 'hover:bg-slate-100 hover:text-slate-950 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                                        }`}
                                >
                                    History
                                </button>
                            )}
                            {!isGuest && onShowProfile && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        onShowProfile?.();
                                        setSidebarOpen(false);
                                    }}
                                    className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:bg-slate-100 hover:text-slate-950 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                                >
                                    Profile
                                </button>
                            )}
                            <button
                                type="button"
                                className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:bg-slate-100 hover:text-slate-950 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                                Insights
                            </button>
                            <button
                                type="button"
                                className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:bg-slate-100 hover:text-slate-950 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                                Status
                            </button>
                            <button
                                type="button"
                                className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:bg-slate-100 hover:text-slate-950 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                                Settings
                            </button>
                        </nav>
                        <div className="mt-10 border-t border-slate-200 pt-6 text-sm text-slate-500 dark:border-slate-900 dark:text-slate-400">
                            <button type="button" className="mb-3 flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:bg-slate-100 hover:text-slate-950 dark:hover:bg-slate-800 dark:hover:text-slate-100">
                                Help
                            </button>
                            <button type="button" className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:bg-slate-100 hover:text-slate-950 dark:hover:bg-slate-800 dark:hover:text-slate-100">
                                Account
                            </button>
                        </div>
                    </aside>
                    {sidebarOpen && (
                        <button
                            onClick={() => setSidebarOpen(false)}
                            className="fixed inset-0 z-40 bg-slate-950/30 backdrop-blur-sm"
                            aria-label="Close menu"
                        />
                    )}

                    <section className="space-y-6">
                        {viewMode === 'history' && (
                            <section className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm shadow-slate-200/40 dark:border-slate-900 dark:bg-black">
                                <div className="flex flex-col gap-4">
                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                        <div>
                                            <h2 className="text-xl font-semibold text-black dark:text-slate-50">Conversation History</h2>
                                            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                                                Select a saved session to review earlier AI conversations.
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setViewMode('main')}
                                            className="rounded-2xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
                                        >
                                            Back to main
                                        </button>
                                    </div>

                                    {loadingHistory ? (
                                        <p className="text-sm text-slate-600 dark:text-slate-400">Loading history…</p>
                                    ) : historyError ? (
                                        <p className="text-sm text-rose-600">{historyError}</p>
                                    ) : historyThreads.length === 0 ? (
                                        <p className="text-sm text-slate-600 dark:text-slate-400">No previous conversations found.</p>
                                    ) : (
                                        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
                                            <div className="space-y-3">
                                                {historyThreads.map((thread) => (
                                                    <button
                                                        key={String(thread.upload_id) + thread.lastUpdated}
                                                        type="button"
                                                        onClick={() => handleThreadSelect(thread)}
                                                        className={`w-full rounded-2xl border px-4 py-4 text-left transition ${selectedThread?.upload_id === thread.upload_id
                                                            ? 'border-slate-900 bg-slate-100 text-slate-950 dark:border-slate-100 dark:bg-slate-900 dark:text-slate-50'
                                                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-black dark:text-slate-300 dark:hover:border-slate-100 dark:hover:bg-slate-800'
                                                            }`}
                                                    >
                                                        <p className="font-semibold">{thread.title}</p>
                                                        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                                                            Last updated {new Date(thread.lastUpdated).toLocaleString()}
                                                        </p>
                                                    </button>
                                                ))}
                                            </div>

                                            <div className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5 dark:border-slate-700 dark:bg-black">
                                                {selectedThread ? (
                                                    <div className="space-y-4">
                                                        <div className="flex items-center justify-between gap-3">
                                                            <div>
                                                                <h3 className="text-lg font-semibold text-slate-950 dark:text-slate-50">Conversation details</h3>
                                                                <p className="text-sm text-slate-600 dark:text-slate-400">Upload ID: {selectedThread.upload_id ?? 'unknown'}</p>
                                                            </div>
                                                        </div>
                                                        <div className="space-y-4">
                                                            {selectedThread.messages.map((message) => (
                                                                <div
                                                                    key={message.id}
                                                                    className={`rounded-2xl p-4 ${message.role === 'user'
                                                                        ? 'bg-white text-slate-900 dark:bg-black dark:text-slate-50'
                                                                        : 'bg-slate-100 text-slate-800 dark:bg-slate-900 dark:text-slate-200'
                                                                        }`}
                                                                >
                                                                    <p className="text-xs uppercase tracking-[0.25em] text-slate-500 dark:text-slate-400">{message.role}</p>
                                                                    <p className="mt-2 text-sm leading-6">{message.text}</p>
                                                                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{new Date(message.created_at).toLocaleString()}</p>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <p className="text-sm text-slate-600 dark:text-slate-400">Select a conversation thread on the left to view its messages.</p>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </section>
                        )}

                        <header className="rounded-[2rem] border border-slate-200 bg-white p-8 shadow-sm shadow-slate-200/40 dark:border-slate-900 dark:bg-black">
                            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                                <div>
                                    <p className="text-sm font-semibold uppercase tracking-[0.35em] text-slate-500 dark:text-slate-400">Agentic Text Analyzer</p>
                                    <h1 className="mt-3 text-3xl font-semibold uppercase tracking-[0.25em]  text-black dark:text-slate-50">File Management</h1>
                                </div>
                                <div className="flex items-center gap-3 rounded-3xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 shadow-sm dark:border-slate-900 dark:bg-black dark:text-slate-300">
                                    <button
                                        type="button"
                                        onClick={toggleDarkMode}
                                        className="rounded-2xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
                                    >
                                        {darkMode ? 'Light Mode' : 'Dark Mode'}
                                    </button>
                                    <span>{userEmail}</span>
                                    <button
                                        type="button"
                                        onClick={onLogout}
                                        className="rounded-2xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
                                    >
                                        Logout
                                    </button>
                                </div>
                            </div>
                        </header>

                        <section className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm shadow-slate-200/40 dark:border-slate-900 dark:bg-black">
                            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                                <div>
                                    <h2 className="text-xl font-semibold text-black dark:text-slate-50">Drag & drop files to index</h2>
                                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Upload a document for analysis.</p>
                                </div>
                                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.3em] text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                                    .txt, .md, .pdf, .docx, .rtf
                                </span>
                            </div>
                            <div className="mt-6 rounded-[1.75rem] border-2 border-dashed border-slate-300 bg-slate-50 p-10 text-center text-slate-600 shadow-sm dark:border-slate-700 dark:bg-black dark:text-slate-300">
                                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-slate-200 text-2xl text-slate-500 dark:bg-slate-900 dark:text-slate-50">
                                    ⬆️
                                </div>
                                <p className="mt-6 text-lg font-semibold text-black dark:text-slate-50">Drag & drop files to index</p>
                                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">or browse your computer</p>
                                <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
                                    <input
                                        id="file-upload"
                                        type="file"
                                        accept=".txt,.md,.markdown,.pdf,.docx,.rtf"
                                        onChange={(event) => {
                                            const selected = event.target.files?.[0] ?? null;
                                            setFile(selected);
                                            setUploadMessage('');
                                            setStatus('');
                                        }}
                                        className="sr-only"
                                    />
                                    <label
                                        htmlFor="file-upload"
                                        className="inline-flex items-center justify-center rounded-2xl bg-slate-950 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
                                    >
                                        Browse computer
                                    </label>
                                    <button
                                        type="button"
                                        onClick={handleUpload}
                                        className="inline-flex items-center justify-center rounded-2xl bg-slate-700 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-600 dark:bg-slate-700 dark:hover:bg-slate-600"
                                    >
                                        Upload file
                                    </button>
                                </div>
                                {uploadMessage && <p className="mt-4 text-sm text-emerald-600">{uploadMessage}</p>}
                            </div>
                        </section>

                        <section className="grid gap-6">
                            <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm shadow-slate-200/40 dark:border-slate-900 dark:bg-black">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div>
                                        <h2 className="text-xl font-semibold text-black dark:text-slate-50">Ask a question</h2>
                                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Use the uploaded document as context for your query.</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleAsk}
                                        className="inline-flex items-center justify-center rounded-2xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
                                    >
                                        Ask AI
                                    </button>
                                </div>
                                <textarea
                                    rows={5}
                                    value={question}
                                    onChange={(event) => setQuestion(event.target.value)}
                                    placeholder="Ask something about your uploaded file..."
                                    className="mt-5 w-full rounded-[1.5rem] border border-slate-300 bg-slate-50 px-4 py-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-300 dark:border-slate-700 dark:bg-black dark:text-slate-50 dark:placeholder:text-slate-500"
                                />
                            </div>

                            <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm shadow-slate-200/40 dark:border-slate-900 dark:bg-black">
                                <div className="flex items-center justify-between gap-4">
                                    <div>
                                        <h2 className="text-xl font-semibold text-black dark:text-slate-50">Analysis Output</h2>
                                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">The AI response appears below after a question is submitted.</p>
                                    </div>
                                </div>
                                <div className="mt-5 min-h-[14rem] rounded-[1.75rem] bg-slate-50 p-6 text-sm leading-7 text-slate-700 shadow-inner dark:bg-black dark:text-slate-200">
                                    {aiResponse || 'Analysis results will appear here after a question is submitted.'}
                                </div>
                            </div>
                        </section>

                        <section className="rounded-[2rem] border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600 shadow-sm shadow-slate-200/40 dark:border-slate-900 dark:bg-black dark:text-slate-300">
                            <span className="font-semibold text-slate-950 dark:text-slate-50">Status:</span> {status || 'Idle'}
                        </section>
                    </section>
                </div>
            </div>
        </main>
    );
}
