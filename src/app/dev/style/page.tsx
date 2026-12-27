import fs from 'node:fs';
import path from 'node:path';
import StyleGalleryClient, { type AssetInventory } from './StyleGalleryClient';

export const dynamic = 'force-dynamic';

function listPngsRelative(dir: string, root: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listPngsRelative(full, root));
    } else if (entry.isFile() && entry.name.endsWith('.png')) {
      out.push('/assets/' + path.relative(root, full).split(path.sep).join('/'));
    }
  }
  return out.sort();
}

export default function StyleGalleryPage() {
  const assetsRoot = path.join(process.cwd(), 'public/assets');
  const manifestPath = path.join(process.cwd(), 'art/assets.json');

  const existingFiles = listPngsRelative(assetsRoot, assetsRoot);
  const existingSet = new Set(existingFiles);

  let manifestItems: AssetInventory['manifestItems'] = [];
  if (fs.existsSync(manifestPath)) {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
      assets: Array<{
        id: string;
        type: string;
        outputFile: string;
        targetSize: [number, number];
        notes: string;
      }>;
    };
    manifestItems = parsed.assets.map((item) => {
      const publicPath = `/assets/${item.outputFile}`;
      return {
        id: item.id,
        type: item.type,
        publicPath,
        targetSize: item.targetSize,
        notes: item.notes,
        ready: existingSet.has(publicPath),
      };
    });
  }

  const inventory: AssetInventory = {
    existingFiles,
    manifestItems,
    formalFiles: existingFiles.filter((f) => !f.startsWith('/assets/poc/')),
    codeGenFiles: existingFiles.filter(
      (f) =>
        f.startsWith('/assets/ui/') ||
        f.startsWith('/assets/fx/') ||
        f.startsWith('/assets/weapons/')
    ),
  };

  return <StyleGalleryClient inventory={inventory} />;
}
