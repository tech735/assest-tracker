import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Printer } from 'lucide-react';
import type { Asset } from '@/types/asset';
import { useSettings } from '@/hooks/useSupabaseData';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/*
 * Label stock: 50 × 25 mm thermal labels, one label per printed page.
 * For another stock, change the width and height below; the QR code and text scale with the height.
 */
const LABEL_W_MM = 50;
const LABEL_H_MM = 25;
const PAD_MM = 1.5;
const QR_MM = LABEL_H_MM - 2 * PAD_MM - 1;
const k = LABEL_H_MM / 25;

const LABEL_CSS = `
.asset-label{box-sizing:border-box;width:${LABEL_W_MM}mm;height:${LABEL_H_MM}mm;padding:${PAD_MM}mm;display:flex;align-items:center;gap:${PAD_MM}mm;overflow:hidden;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif;line-height:1.15}
.asset-label svg{flex:none;width:${QR_MM}mm;height:${QR_MM}mm}
.asset-label .l-text{min-width:0;flex:1}
.asset-label .l-tag{font:700 ${9 * k}pt/1.1 Consolas,"Courier New",monospace;white-space:nowrap}
.asset-label .l-name,.asset-label .l-sn{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.asset-label .l-name{margin-top:.6mm;font-size:${6.5 * k}pt;font-weight:700}
.asset-label .l-sn{font-size:${6 * k}pt}
.asset-label .l-org{margin-top:.6mm;font-size:${5.5 * k}pt;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.label-preview .asset-label{zoom:1.5;outline:1px dashed #a3a3a3}
`;

// Only mounted while a label dialog is open, so it never affects printing other pages.
const PRINT_CSS = `
@media screen{.label-print-root{display:none}}
@media print{
  @page{size:${LABEL_W_MM}mm ${LABEL_H_MM}mm;margin:0}
  html,body{margin:0!important;padding:0!important;height:auto!important;min-height:0!important;overflow:visible!important;background:#fff!important}
  body>*:not(.label-print-root){display:none!important}
  .label-print-root .asset-label{break-after:page}
  .label-print-root .asset-label:last-child{break-after:auto}
}
`;

type LabelAsset = Pick<Asset, 'id' | 'assetTag' | 'name' | 'serialNumber'>;

const assetUrl = (asset: Pick<Asset, 'id'>) => `${window.location.origin}/assets/${asset.id}`;

/** Same name and fallback as the Settings label preview. */
function useOrgName() {
  const { data: settings } = useSettings();
  return settings?.orgName || 'KOTU';
}

function AssetLabel({ asset, org }: { asset: LabelAsset; org: string }) {
  return (
    <div className="asset-label">
      <QRCodeSVG value={assetUrl(asset)} size={96} level="M" marginSize={0} />
      <div className="l-text">
        <p className="l-tag">{asset.assetTag}</p>
        <p className="l-name">{asset.name}</p>
        <p className="l-sn">S/N {asset.serialNumber || '—'}</p>
        <p className="l-org">Property of {org}</p>
      </div>
    </div>
  );
}

/** The real label, enlarged on screen, for the Settings page. */
export function LabelPreview({ asset, org }: { asset: LabelAsset; org: string }) {
  return (
    <div className="label-preview">
      <style>{LABEL_CSS}</style>
      <AssetLabel asset={asset} org={org} />
    </div>
  );
}

export function LabelDialog({ asset, open, onOpenChange }: { asset: Asset; open: boolean; onOpenChange: (o: boolean) => void }) {
  return <LabelsDialog assets={[asset]} open={open} onOpenChange={onOpenChange} />;
}

/** Prints the labels one per page on the label printer (e.g. everything from one delivery). */
export function LabelsDialog({ assets, open, onOpenChange }: { assets: Asset[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const org = useOrgName();
  const n = assets.length;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{n === 1 ? 'Asset label' : `${n} asset labels`}</DialogTitle>
          <DialogDescription>
            {LABEL_W_MM} × {LABEL_H_MM} mm, one per label. In the print window choose the label printer, paper size {LABEL_W_MM} × {LABEL_H_MM} mm, margins None and scale 100%.
          </DialogDescription>
        </DialogHeader>
        <div className="label-preview -mx-1 flex flex-1 flex-col items-center gap-3 overflow-y-auto px-1 py-1">
          {assets.map((a) => <AssetLabel key={a.id} asset={a} org={org} />)}
        </div>
        <Button onClick={() => window.print()} className="w-full sm:w-auto sm:justify-self-end">
          <Printer /> Print {n} label{n === 1 ? '' : 's'}
        </Button>
      </DialogContent>
      {open &&
        createPortal(
          <div className="label-print-root">
            <style>{LABEL_CSS + PRINT_CSS}</style>
            {assets.map((a) => <AssetLabel key={a.id} asset={a} org={org} />)}
          </div>,
          document.body,
        )}
    </Dialog>
  );
}
