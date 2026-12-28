"use client";

import { useState, useEffect, useRef } from "react";
import { DashboardProvider, useDashboard } from "./DashboardProvider";
import { OverviewStrip } from "./OverviewStrip";
import { TopologyMap } from "./TopologyMap";
import { LiveActivityPanel } from "./LiveActivityPanel";
import { ServiceGrid } from "./ServiceCard";
import { DetailsDrawer } from "./DetailsDrawer";
import { ConnectionModal } from "./ConnectionModal";
import { CommandPalette } from "./CommandPalette";
import { SetupWorkspace } from "./SetupWorkspace";
import Image from "next/image";
import { Activity, Plus, Plug } from "lucide-react";

function DashboardContent() {
  const { demoMode, toggleDemoMode, loading, lastUpdated, refresh, connections } =
    useDashboard();
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<
    "overview" | "playground" | "constellation" | "activity" | undefined
  >(undefined);
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Setup view: auto-shown on a fresh stack, or opened manually
  const [setupView, setSetupView] = useState(false);
  const setupShownRef = useRef(false);

  // Auto-render the setup workspace when no connections exist yet
  useEffect(() => {
    if (!loading && !demoMode && connections.length === 0 && !setupShownRef.current) {
      setupShownRef.current = true;
      setSetupView(true);
    }
  }, [loading, demoMode, connections.length]);

  // Ctrl+K / Cmd+K for command palette
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Activity size={24} className="text-cyan animate-pulse" />
      </div>
    );
  }

  // Initial Setup workflow (fresh stack or manually opened)
  if (setupView) {
    return (
      <>
        <SetupWorkspace
          onExit={() => setSetupView(false)}
          onEdit={(id) => {
            setEditId(id);
            setModalOpen(true);
          }}
        />
        {/* Edit modal still works while the setup view is open */}
        <ConnectionModal
          open={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setEditId(null);
          }}
          editId={editId}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen dot-grid">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-[#090B10]/80 backdrop-blur-sm border-b border-white/[0.06]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between h-14">
          <div className="flex items-center gap-3">
            <Image
              src="/logo.png"
              alt="Synapse"
              width={480}
              height={241}
              priority
              className="h-9 w-auto"
            />
            <span className="text-[10px] text-gray-600 hidden md:inline">
              Local &amp; Hybrid AI Control Plane
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Last updated */}
            {lastUpdated && (
              <span className="text-[10px] text-gray-600 telemetry hidden sm:block">
                {new Date(lastUpdated).toLocaleTimeString()}
              </span>
            )}

            {/* Command palette trigger */}
            <button
              onClick={() => setPaletteOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-gray-500 hover:text-gray-300 hover:bg-white/[0.04] transition-colors"
              title="Command Palette (Ctrl+K)"
            >
              <kbd className="hidden sm:inline text-[10px]">Ctrl+K</kbd>
            </button>

            {/* Setup */}
            <button
              onClick={() => setSetupView(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-gray-500 hover:text-gray-300 hover:bg-white/[0.04] transition-colors"
              title="Initial Setup"
            >
              <Plug size={13} />
              <span className="hidden sm:inline">Setup</span>
            </button>

            {/* Add Connection */}
            <button
              onClick={() => {
                setEditId(null);
                setModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-cyan/10 text-cyan hover:bg-cyan/20 transition-colors"
            >
              <Plus size={13} />
              Add Connection
            </button>

            {/* Demo Mode toggle */}
            <button
              onClick={toggleDemoMode}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                demoMode
                  ? "bg-violet/15 text-violet border border-violet/30"
                  : "bg-white/[0.04] text-gray-500 hover:text-gray-300 hover:bg-white/[0.06]"
              }`}
              title={demoMode ? "Disable Demo Mode" : "Enable Demo Mode"}
            >
              <Activity size={13} />
              Demo
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col gap-5">
        {/* Active Models Overview Strip */}
        <OverviewStrip />

        {/* Hero Row: Topology Map (2/3) + Live Activity (1/3) on desktop, stacked on mobile */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <TopologyMap onNodeClick={setDrawerId} />
          </div>
          <div className="lg:col-span-1">
            <LiveActivityPanel onNodeClick={setDrawerId} />
          </div>
        </div>

        {/* Service Cards Grid */}
        <ServiceGrid
          onInspect={(id) => {
            setDrawerTab(undefined);
            setDrawerId(id);
          }}
          onInspectTab={(id, tab) => {
            setDrawerTab(tab);
            setDrawerId(id);
          }}
          onEdit={(id) => {
            setEditId(id);
            setModalOpen(true);
          }}
        />
      </main>

      {/* Details Drawer */}
      {drawerId && (
        <DetailsDrawer
          key={`${drawerId}:${drawerTab ?? "default"}`}
          connectionId={drawerId}
          initialTab={drawerTab}
          onClose={() => setDrawerId(null)}
          onEdit={(id) => {
            setEditId(id);
            setModalOpen(true);
          }}
        />
      )}

      {/* Connection Modal */}
      <ConnectionModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditId(null);
        }}
        editId={editId}
      />

      {/* Command Palette */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onInspect={setDrawerId}
        onAddConnection={() => setModalOpen(true)}
        onOpenSetup={() => setSetupView(true)}
      />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <DashboardProvider>
      <DashboardContent />
    </DashboardProvider>
  );
}