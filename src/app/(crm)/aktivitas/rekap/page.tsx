import { SearchParams } from '@/lib/params';
import { AktivitasPage } from '../shared';

export default function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <AktivitasPage searchParams={searchParams} view="rekap" />;
}
