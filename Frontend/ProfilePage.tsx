import { useEffect, useState } from 'react';
import { API_URL } from './api';

interface ProfilePageProps {
    token: string | null;
    onBack: () => void;
    onLogout: () => void;
}
interface ProfileData {
    email: string;
    username: string;
    age: number;
}

export default function ProfilePage({ token, onBack, onLogout }: ProfilePageProps) {
    const [profile, setProfile] = useState<ProfileData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        const fetchProfile = async () => {
            setLoading(true);
            setError('');
            try {
                const response = await fetch(`${API_URL}/profile`, {
                    method: 'GET',
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                });
                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data.detail || 'Failed to fetch profile.');
                }
                setProfile(data);
            } catch (err) {
                setError((err as Error).message);
            } finally {
                setLoading(false);
            }
        };

        fetchProfile();
    }, [token]);

    return (
        <main className="min-h-screen bg-slate-100 text-slate-950 px-4 py-10 sm:px-6 lg:px-12 dark:bg-black dark:text-slate-50">
            <div className="mx-auto max-w-3xl space-y-6 rounded-[2rem] border border-slate-200 bg-white p-8 shadow-sm shadow-slate-200/40 dark:border-slate-900 dark:bg-slate-950">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.35em] text-slate-500 dark:text-slate-400">Profile</p>
                        <h1 className="mt-3 text-3xl font-semibold text-slate-950 dark:text-slate-50">Your Account</h1>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            type="button"
                            onClick={onBack}
                            className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-50"
                        >
                            Back to dashboard
                        </button>
                        <button
                            type="button"
                            onClick={onLogout}
                            className="rounded-2xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
                        >
                            Logout
                        </button>
                    </div>
                </div>

                {loading ? (
                    <p className="text-sm text-slate-600 dark:text-slate-400">Loading profile…</p>
                ) : error ? (
                    <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950/20 dark:text-rose-300">{error}</p>
                ) : profile ? (
                    <div className="grid gap-6 sm:grid-cols-2">
                        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-800 dark:bg-slate-900">
                            <p className="text-xs uppercase tracking-[0.35em] text-slate-500 dark:text-slate-400">Email</p>
                            <p className="mt-4 text-lg font-semibold text-slate-950 dark:text-slate-50">{profile.email}</p>
                        </div>
                        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-800 dark:bg-slate-900">
                            <p className="text-xs uppercase tracking-[0.35em] text-slate-500 dark:text-slate-400">Username</p>
                            <p className="mt-4 text-lg font-semibold text-slate-950 dark:text-slate-50">{profile.username}</p>
                        </div>
                        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-800 dark:bg-slate-900 sm:col-span-2">
                            <p className="text-xs uppercase tracking-[0.35em] text-slate-500 dark:text-slate-400">Age</p>
                            <p className="mt-4 text-lg font-semibold text-slate-950 dark:text-slate-50">{profile.age}</p>
                        </div>
                    </div>
                ) : (
                    <p className="text-sm text-slate-600 dark:text-slate-400">No profile information available.</p>
                )}
            </div>
        </main>
    );
}
