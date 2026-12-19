import { SearchParams } from '@/lib/params';
import { ResponPage } from '../shared';

export default function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <ResponPage searchParams={searchParams} view="rekap" />;
}
