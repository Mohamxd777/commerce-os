import CatalogApp from './pages/catalog/CatalogApp.jsx';
import PreviewApp from './pages/preview/PreviewApp.jsx';

export default function App() {
  return import.meta.env.VITE_PREVIEW_MODE === 'true' ? <PreviewApp /> : <CatalogApp />;
}
