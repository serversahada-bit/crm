import { SearchParams } from '@/lib/params';
import { DataFinalPage } from '../shared';

export default function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <DataFinalPage searchParams={searchParams} kind="bulanan" />;
}
