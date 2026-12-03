import type { Metadata } from 'next';
import LawyerShell from '@/app/components/lawyer/LawyerShell';
import LawyerLegalDb from '@/app/components/lawyer/LawyerLegalDb';

export const metadata: Metadata = {
    title: 'Právní databáze | Kancelář Pro',
    robots: { index: false },
};

export default function Page() {
    return <LawyerShell active="pravo"><LawyerLegalDb /></LawyerShell>;
}
