import type { ReactNode } from "react";
import { Download, Share2, Sparkles } from "lucide-react";
import { tr } from "@/lib/i18n";
import RoomScene, { NewSofa } from "./RoomScene";

/** The part of the room an upright phone sees. */
const UPRIGHT = "348 0 484 640";

function Phone({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden="true" className="mx-auto w-full max-w-[250px] rounded-[2.25rem] bg-[#070707] p-2 ring-1 ring-white/15">
      <div className="relative flex aspect-[9/17] flex-col overflow-hidden rounded-[1.8rem]">{children}</div>
    </div>
  );
}

const ProductScreen = () => (
  <div className="flex h-full flex-col bg-white text-neutral-900">
    <div className="border-b border-neutral-200 px-4 pb-2.5 pt-4 text-sm font-medium">{tr("Your shop", "Twój sklep")}</div>
    <div className="aspect-[4/3] overflow-hidden bg-neutral-100">
      <svg viewBox="340 320 500 230" className="h-full w-full"><NewSofa /></svg>
    </div>
    <div className="flex flex-1 flex-col gap-2 px-4 py-4">
      <p className="text-[15px] font-medium leading-tight">{tr("Three-seat sofa", "Sofa trzyosobowa")}</p>
      <p className="text-sm text-neutral-500">220 × 95 × 82 cm</p>
      <div className="mt-auto rounded bg-neutral-900 py-2.5 text-center text-[13px] text-white">{tr("Add to cart", "Dodaj do koszyka")}</div>
      <div className="flex items-center justify-center gap-1.5 rounded bg-primary py-2.5 text-center text-[13px] font-medium text-black">
        <Sparkles className="h-3.5 w-3.5" />{tr("See it in your room", "Zobacz w swoim pokoju")}
      </div>
    </div>
  </div>
);

const CameraScreen = () => (
  <div className="flex h-full flex-col bg-black">
    <div className="relative flex-1 overflow-hidden">
      <RoomScene sofa="old" view={UPRIGHT} className="absolute inset-0 h-full w-full" />
      <p className="absolute inset-x-3 top-4 rounded bg-black/65 px-2 py-1.5 text-center text-[13px] text-white">{tr("Point at the old sofa", "Skieruj na starą sofę")}</p>
    </div>
    <div className="flex h-32 items-center justify-center"><span className="h-14 w-14 rounded-full border-4 border-white p-1"><span className="block h-full w-full rounded-full bg-white" /></span></div>
  </div>
);

const ResultScreen = () => (
  <div className="flex h-full flex-col bg-background">
    <div className="relative flex-1 overflow-hidden"><RoomScene sofa="new" view={UPRIGHT} className="absolute inset-0 h-full w-full" /></div>
    <div className="flex h-32 items-center gap-2 px-3">
      <span className="flex flex-1 items-center justify-center gap-1.5 rounded bg-primary py-2.5 text-[13px] font-medium text-black"><Download className="h-3.5 w-3.5" />{tr("Save", "Zapisz")}</span>
      <span className="flex flex-1 items-center justify-center gap-1.5 rounded border border-border py-2.5 text-[13px]"><Share2 className="h-3.5 w-3.5" />{tr("Share", "Udostępnij")}</span>
    </div>
  </div>
);

/** What a shopper does, on three drawn phones. */
export default function ShopperSteps() {
  const steps = [
    { screen: <ProductScreen />, title: tr("Taps the button on your product page", "Klika przycisk przy produkcie"), body: tr("It sits under “Add to cart”. There is no app to install and no account to create.", "Jest pod „Dodaj do koszyka”. Bez instalowania aplikacji i bez zakładania konta.") },
    { screen: <CameraScreen />,  title: tr("Takes a photo of the room", "Robi zdjęcie pokoju"), body: tr("The old furniture can stay where it is. On a computer, a code opens the camera on the phone.", "Stary mebel może zostać na miejscu. Na komputerze wystarczy zeskanować kod telefonem.") },
    { screen: <ResultScreen />,  title: tr("Sees your furniture in it", "Widzi w nim Twój mebel"), body: tr("The picture can be saved or sent to someone at home before they decide together.", "Zdjęcie może zapisać lub wysłać domownikom, żeby zdecydować razem.") },
  ];
  return (
    <ol className="grid gap-12 md:grid-cols-3 md:gap-8">
      {steps.map(({ screen, title, body }) => (
        <li key={title} className="flex flex-col gap-6">
          <Phone>{screen}</Phone>
          <div className="mx-auto flex max-w-xs flex-col gap-2 text-center">
            <h3 className="text-xl !font-medium !tracking-normal">{title}</h3>
            <p className="leading-relaxed text-muted-foreground">{body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
