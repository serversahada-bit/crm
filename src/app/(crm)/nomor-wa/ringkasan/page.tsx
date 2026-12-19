import { SearchParams } from '@/lib/params';
import { NomorWaPage } from '../shared';

export default function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <NomorWaPage searchParams={searchParams} view="rekap" />;
}
