import { useState } from 'react';
import { z } from 'zod';
import { API_URL } from './api';

const loginSchema = z.object({
    email: z.string().email({ message: 'Enter a valid email address.' }),
    password: z.string().min(8, { message: 'Password must be at least 8 characters.' }),
});

interface LoginPageProps {
    onLoginSuccess: (token: string, email: string) => void;
    onSwitchToSignup: () => void;
    onContinueAsGuest: () => void;
}

export default function LoginPage({ onLoginSuccess, onSwitchToSignup, onContinueAsGuest }: LoginPageProps) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [message, setMessage] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async () => {
        setMessage('');

        const result = loginSchema.safeParse({ email, password });
        if (!result.success) {
            setMessage(result.error.errors[0]?.message ?? 'Enter valid credentials.');
            return;
        }

        setLoading(true);
        try {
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
                setMessage(data.detail || 'Login failed.');
                return;
            }
            onLoginSuccess(data.access_token, email);
        } catch (error) {
            console.error(error);
            setMessage('Login request failed.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6 lg:px-12">
            <div className="mx-auto max-w-2xl space-y-8">
                <section className="rounded-[2rem] border border-slate-200 bg-white p-10 shadow-sm shadow-slate-200/40">
                    <div className="flex flex-col gap-3">
                        <p className="text-xs font-semibold uppercase tracking-[0.35em] text-slate-500">Sign in</p>
                        <h1 className="text-4xl font-semibold text-slate-950">Access your workspace</h1>
                        <p className="max-w-xl text-sm text-slate-600">
                            Enter your email and password to continue. Guests can also start immediately with limited AI access.
                        </p>
                    </div>

                    <div className="mt-10 space-y-4">
                        <input
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            placeholder="Email"
                            className="w-full rounded-[1.75rem] border border-slate-200 bg-slate-50 px-5 py-4 text-sm text-slate-900 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
                        />
                        <input
                            type="password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            placeholder="Password"
                            className="w-full rounded-[1.75rem] border border-slate-200 bg-slate-50 px-5 py-4 text-sm text-slate-900 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
                        />
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={loading}
                            className="w-full rounded-[1.75rem] bg-slate-950 px-6 py-4 text-sm font-semibold text-white shadow-lg shadow-slate-900/10 transition duration-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-700"
                        >
                            {loading ? 'Signing in...' : 'Sign In'}
                        </button>
                        {message && <p className="text-sm text-rose-600">{message}</p>}
                    </div>

                    <div className="mt-10 border-t border-slate-200 pt-6 text-sm text-slate-600">
                        <div className="flex items-center justify-between">
                            <span>New here?</span>
                            <button
                                type="button"
                                onClick={onSwitchToSignup}
                                className="font-semibold text-slate-950 transition hover:text-slate-700"
                            >
                                Create an account
                            </button>
                        </div>
                        <button
                            type="button"
                            onClick={onContinueAsGuest}
                            className="mt-5 w-full rounded-[1.75rem] border border-slate-300 bg-slate-950 px-6 py-4 text-sm font-semibold text-white transition duration-200 hover:bg-slate-800"
                        >
                            Continue as guest
                        </button>
                    </div>
                </section>
            </div>
        </main>
    );
}
