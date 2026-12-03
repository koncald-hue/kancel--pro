import type { Metadata } from 'next';
import LawyerShell from '@/app/components/lawyer/LawyerShell';
import LawyerApplicants from '@/app/components/lawyer/LawyerApplicants';

export const metadata: Metadata = {
    title: 'Uchazeči | Kancelář Pro',
    robots: { index: false },
};

export default function Page() {
    return <LawyerShell active="uchazeci"><LawyerApplicants /></LawyerShell>;
}
