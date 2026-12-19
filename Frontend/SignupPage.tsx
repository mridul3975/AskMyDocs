import { useState } from 'react';
import { z } from 'zod';
import { API_URL } from './api';

const signupSchema = z.object({
    email: z.string().email({ message: 'Enter a valid email address.' }),
    username: z.string().min(3, { message: 'Username must be at least 3 characters.' }),
    age: z.number().min(13, { message: 'Age must be at least 13.' }).max(120, { message: 'Enter a valid age.' }),
    password: z.string().min(8, { message: 'Password must be at least 8 characters.' }),
});

interface SignupPageProps {
    onSignupSuccess: (token: string, email: string) => void;
    onSwitchToLogin: () => void;
}

export default function SignupPage({ onSignupSuccess, onSwitchToLogin }: SignupPageProps) {
    const [email, setEmail] = useState('');
    const [username, setUsername] = useState('');
    const [age, setAge] = useState<number | ''>('');
    const [password, setPassword] = useState('');
    const [message, setMessage] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async () => {
        setMessage('');

        const result = signupSchema.safeParse({ email, username, age: typeof age === 'string' ? Number(age) : age, password });
        if (!result.success) {
            setMessage(result.error.errors[0]?.message ?? 'Enter valid signup details.');
            return;
        }

        setLoading(true);
        try {
            const response = await fetch(`${API_URL}/signup`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, username, age: result.data.age, password }),
            });
            const data = await response.json();
            if (!response.ok) {
                setMessage(data.detail || data.message || 'Signup failed.');
                return;
            }
            onSignupSuccess(data.access_token, data.email);
        } catch (error) {
            console.error(error);
            setMessage('Signup request failed.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-xl space-y-6">
                <section className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm shadow-slate-200/50">
                    <h1 className="text-3xl font-semibold text-slate-900">Create Account</h1>
                    <p className="mt-2 text-slate-600">Sign up to save your uploads and questions.</p>
                    <div className="mt-6 space-y-4">
                        <input
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            placeholder="Email"
                            className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-300"
                        />
                        <input
                            type="text"
                            value={username}
                            onChange={(event) => setUsername(event.target.value)}
                            placeholder="Username"
                            className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-300"
                        />
                        <input
                            type="number"
                            value={age}
                            min={13}
                            max={120}
                            onChange={(event) => setAge(event.target.value === '' ? '' : Number(event.target.value))}
                            placeholder="Age"
                            className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-300"
                        />
                        <input
                            type="password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            placeholder="Password"
                            className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-300"
                        />
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={loading}
                            className="w-full rounded-[1.75rem] bg-slate-950 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-slate-900/10 transition duration-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-700"
                        >
                            {loading ? 'Creating account...' : 'Sign Up'}
                        </button>
                        {message && <p className="text-sm text-slate-700">{message}</p>}
                    </div>
                    <footer className="mt-6 flex items-center justify-between text-sm text-slate-600">
                        <span>Already have an account?</span>
                        <button
                            type="button"
                            onClick={onSwitchToLogin}
                            className="font-semibold text-sky-600 hover:text-sky-500"
                        >
                            Log in
                        </button>
                    </footer>
                </section>
            </div>
        </main>
    );
}
