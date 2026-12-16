import { FileText, LayoutDashboard, MessageSquare, RefreshCw, Upload } from 'lucide-react';
import BrandMark from './BrandMark';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'ask-ai', label: 'Ask AI', icon: MessageSquare },
  { id: 'insight', label: 'Daily report', icon: FileText },
  { id: 'upload', label: 'Import CSV', icon: Upload },
];

export default function Sidebar({ activeTab, onSelect, isOnline, onRefresh }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <BrandMark />
        <span className="brand-name">Pulse Analytics</span>
      </div>

      <nav className="nav" aria-label="Main">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`nav-item ${activeTab === id ? 'active' : ''}`}
            aria-current={activeTab === id ? 'page' : undefined}
            onClick={() => onSelect(id)}
          >
            <Icon strokeWidth={1.5} />
            {label}
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="status">
          <span className={`status-dot ${isOnline ? 'live' : ''}`} />
          <span className="status-label">{isOnline ? 'Live data' : 'Sample data'}</span>
        </div>
        <button type="button" className="text-button" onClick={onRefresh}>
          <RefreshCw strokeWidth={1.5} />
          Refresh
        </button>
      </div>
    </aside>
  );
}
