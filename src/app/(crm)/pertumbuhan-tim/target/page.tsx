import { SearchParams } from '@/lib/params';
import { PertumbuhanTimPage } from '../shared';

export default function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <PertumbuhanTimPage searchParams={searchParams} view="input" />;
}
