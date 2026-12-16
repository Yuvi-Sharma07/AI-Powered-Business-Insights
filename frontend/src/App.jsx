import { useState } from 'react';
import Sidebar from './components/Sidebar';
import { useChat } from './hooks/useChat';
import { useCsvImport } from './hooks/useCsvImport';
import { useDashboardData } from './hooks/useDashboardData';
import { formatDay, formatMonth } from './lib/format';
import AskAiPage from './pages/AskAiPage';
import DailyReportPage from './pages/DailyReportPage';
import DashboardPage from './pages/DashboardPage';
import ImportPage from './pages/ImportPage';
import './App.css';

const pageCopy = (tab, latestInsight) =>
  ({
    dashboard: {
      title: 'Sales overview',
      subtitle: 'Revenue and orders from completed sales',
    },
    'ask-ai': {
      title: 'Ask a question',
      subtitle: 'Write it in plain English. Pulse turns it into a read-only SQL query, runs it and explains the result',
    },
    insight: {
      title: 'Daily report',
      subtitle: latestInsight ? `Summary for ${formatDay(latestInsight.date)}` : 'Written automatically every morning at 01:00',
    },
    upload: {
      title: 'Import sales data',
      subtitle: 'Add orders from a CSV export and rebuild the dashboard',
    },
  })[tab];

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const data = useDashboardData();
  // Chat and import state live here so they survive switching tabs.
  const chat = useChat(data.isOnline);
  const csv = useCsvImport({
    isOnline: data.isOnline,
    onImported: async () => {
      await data.reload();
      setActiveTab('dashboard');
    },
  });

  const copy = pageCopy(activeTab, data.latestInsight);
  const period = data.trends.length
    ? `${formatMonth(data.trends[0].month, true)} – ${formatMonth(data.trends[data.trends.length - 1].month, true)}`
    : null;

  return (
    <div className="app">
      <Sidebar activeTab={activeTab} onSelect={setActiveTab} isOnline={data.isOnline} onRefresh={data.reload} />

      <main className="main">
        {data.loading ? (
          <div className="loading">
            <div className="spinner" />
            <span>Loading sales data</span>
          </div>
        ) : (
          <div className="page" key={activeTab}>
            <header className="page-header">
              <div>
                <h1>{copy.title}</h1>
                <p>{copy.subtitle}</p>
              </div>
              {activeTab === 'dashboard' && period && <span className="meta">{period}</span>}
            </header>

            {activeTab === 'dashboard' && <DashboardPage data={data} onOpenReport={() => setActiveTab('insight')} />}
            {activeTab === 'ask-ai' && <AskAiPage chat={chat} />}
            {activeTab === 'insight' && <DailyReportPage latestInsight={data.latestInsight} anomalies={data.anomalies} />}
            {activeTab === 'upload' && <ImportPage csv={csv} />}
          </div>
        )}
      </main>
    </div>
  );
}
