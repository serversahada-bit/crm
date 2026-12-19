import { SearchParams } from '@/lib/params';
import { MatriksPage } from '../shared';

export default function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <MatriksPage searchParams={searchParams} view="rekap" />;
}
