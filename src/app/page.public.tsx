import { getAllNovels } from "@/lib/data";
import LibraryView from "@/components/LibraryView";
import { shareMetadata } from "@/lib/share";
export const metadata = shareMetadata({ title: "Folio", description: "A personal library of stories", path: "/" });
export default function Home() { return <LibraryView novels={getAllNovels()} feedHref="/feed.xml" />; }
