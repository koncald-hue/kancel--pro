import type { Metadata } from 'next';
import LawyerShell from '@/app/components/lawyer/LawyerShell';
import LawyerCases from '@/app/components/lawyer/LawyerCases';
import CaseTrash from '@/app/components/lawyer/CaseTrash';

export const metadata: Metadata = {
    title: 'Kancelář | Kancelář Pro',
    robots: { index: false },
};

export default function Page() {
    return <LawyerShell active="veci"><LawyerCases /><CaseTrash /></LawyerShell>;
}
