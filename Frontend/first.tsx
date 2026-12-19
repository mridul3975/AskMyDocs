import { useEffect, useState } from 'react';
import { API_URL } from './api';

const STORAGE_KEY = 'rag_auth_token';
const STORAGE_EMAIL = 'rag_auth_email';

export default function First() {
    const [file, setFile] = useState<File | null>(null);
    const [question, setQuestion] = useState('');
    const [aiResponse, setAiResponse] = useState('');
    const [status, setStatus] = useState('');
    const [uploadMessage, setUploadMessage] = useState('');
    const [token, setToken] = useState<string | null>(null);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [authMessage, setAuthMessage] = useState('');
    const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
    const [userEmail, setUserEmail] = useState<string | null>(null);

    useEffect(() => {
        const savedToken = localStorage.getItem(STORAGE_KEY);
        const savedEmail = localStorage.getItem(STORAGE_EMAIL);
        if (savedToken) {
            setToken(savedToken);
        }
        if (savedEmail) {
            setUserEmail(savedEmail);
        }
    }, []);

    const saveAuth = (newToken: string, emailAddress: string) => {
        localStorage.setItem(STORAGE_KEY, newToken);
        localStorage.setItem(STORAGE_EMAIL, emailAddress);
        setToken(newToken);
        setUserEmail(emailAddress);
    };

    const clearAuth = () => {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(STORAGE_EMAIL);
        setToken(null);
        setUserEmail(null);
    };

    const getAuthHeaders = (): Record<string, string> => {
        return token ? { Authorization: `Bearer ${token}` } : {};
    };

    const handleAuthSubmit = async () => {
        setAuthMessage('');

        if (!email.trim() || !password.trim()) {
            setAuthMessage('Email and password are required.');
            return;
        }

        try {
            if (authMode === 'signup') {
                const response = await fetch(`${API_URL}/signup`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, password }),
                });
                const data = await response.json();
                if (!response.ok) {
                    setAuthMessage(data.detail || data.message || 'Signup failed.');
                    return;
                }
                setAuthMessage('Signup successful. Please log in now.');
                setAuthMode('login');
            } else {
                const body = new URLSearchParams();
                body.append('username', email);
                body.append('password', password);

                const response = await fetch(`${API_URL}/token`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: body.toString(),
                });
                const data = await response.json();
                if (!response.ok) {
                    setAuthMessage(data.detail || 'Login failed.');
                    return;
                }
                saveAuth(data.access_token, email);
                setAuthMessage('Logged in successfully.');
            }
        } catch (error) {
            console.error(error);
            setAuthMessage('Auth request failed.');
        }
    };

    const handleUpload = async () => {
        if (!file) {
            setStatus('Select a file before uploading.');
            return;
        }
        if (!token) {
            setStatus('Log in first to upload a file.');
            return;
        }

        setStatus('Uploading file...');
        const formData = new FormData();
        formData.append('file', file);

        try {
            const response = await fetch(`${API_URL}/upload`, {
                method: 'POST',
                body: formData,
                headers: getAuthHeaders(),
            });

            const data = await response.json();
            setUploadMessage(data.message || 'Upload completed.');
            setStatus('File uploaded successfully.');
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
        if (!token) {
            setStatus('Log in first to ask a question.');
            return;
        }

        setStatus('Sending question...');

        try {
            const response = await fetch(`${API_URL}/ask`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...getAuthHeaders(),
                },
                body: JSON.stringify({ question }),
            });

            const data = await response.json();
            setAiResponse(data.answer ?? JSON.stringify(data));
            setStatus('Response received.');
        } catch (error) {
            console.error(error);
            setStatus('Request failed. Check the backend and try again.');
        }
    };

    return (
        <main className="min-h-screen bg-slate-50 text-slate-900 px-4 py-8 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-4xl space-y-6">
                <header className="rounded-3xl border border-slate-200 bg-white/80 p-8 shadow-sm shadow-slate-200/50 backdrop-blur">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h1 className="text-3xl font-semibold tracking-tight text-slate-900">RAG File Upload + Question</h1>
                            <p className="mt-2 text-slate-600">Upload a text file, then ask a question based on your account.</p>
                        </div>
                        <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 shadow-sm">
                            <div className="font-semibold text-slate-900">{userEmail ? `Signed in as ${userEmail}` : 'Not signed in'}</div>
                            {userEmail ? (
                                <button
                                    type="button"
                                    onClick={clearAuth}
                                    className="rounded-xl bg-slate-900 px-4 py-2 text-white transition hover:bg-slate-800"
                                >
                                    Logout
                                </button>
                            ) : (
                                <span>Login or signup below.</span>
                            )}
                        </div>
                    </div>
                </header>

                {!token ? (
                    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm shadow-slate-200/50">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <h2 className="text-xl font-semibold text-slate-900">{authMode === 'login' ? 'Login' : 'Sign Up'}</h2>
                            <button
                                type="button"
                                onClick={() => {
                                    setAuthMode(authMode === 'login' ? 'signup' : 'login');
                                    setAuthMessage('');
                                }}
                                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
                            >
                                {authMode === 'login' ? 'Switch to Sign Up' : 'Switch to Login'}
                            </button>
                        </div>

                        <div className="mt-6 grid gap-4">
                            <input
                                type="email"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                placeholder="Email"
                                className="rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                            />
                            <input
                                type="password"
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                placeholder="Password"
                                className="rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                            />
                            <button
                                type="button"
                                onClick={handleAuthSubmit}
                                className="rounded-xl bg-sky-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                            >
                                {authMode === 'login' ? 'Log In' : 'Create Account'}
                            </button>
                            {authMessage && <p className="text-sm text-rose-600">{authMessage}</p>}
                        </div>
                    </section>
                ) : null}

                <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm shadow-slate-200/50">
                    <h2 className="text-xl font-semibold text-slate-900">Upload text file</h2>
                    <div className="mt-4 flex flex-col gap-4">
                        <input
                            className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                            type="file"
                            accept=".txt"
                            onChange={(event) => {
                                const selected = event.target.files?.[0] ?? null;
                                setFile(selected);
                                setUploadMessage('');
                                setStatus('');
                            }}
                        />
                        <button
                            type="button"
                            onClick={handleUpload}
                            className="inline-flex w-full items-center justify-center rounded-xl bg-sky-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                        >
                            Upload File
                        </button>
                        {uploadMessage && <p className="text-sm text-emerald-600">{uploadMessage}</p>}
                    </div>
                </section>

                <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm shadow-slate-200/50">
                    <h2 className="text-xl font-semibold text-slate-900">Ask a question</h2>
                    <textarea
                        rows={4}
                        value={question}
                        onChange={(event) => setQuestion(event.target.value)}
                        placeholder="Ask something about your uploaded file..."
                        className="mt-4 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                    />
                    <button
                        type="button"
                        onClick={handleAsk}
                        className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-400"
                    >
                        Ask AI
                    </button>
                </section>

                <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm shadow-slate-200/50">
                    <h2 className="text-xl font-semibold text-slate-900">AI Response</h2>
                    <div className="mt-4 min-h-[8rem] rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-700 shadow-inner">
                        {aiResponse || 'The AI response will appear here.'}
                    </div>
                </section>

                <section className="rounded-3xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600 shadow-sm shadow-slate-200/50">
                    <span className="font-medium text-slate-900">Status:</span> {status || 'Idle'}
                </section>
            </div>
        </main>
    );
}
