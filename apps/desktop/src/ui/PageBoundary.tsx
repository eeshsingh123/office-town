import { TriangleAlert } from "lucide-react";
import { Component, type ReactNode } from "react";
import { Button } from "./Button.tsx";
import { EmptyState } from "./EmptyState.tsx";

interface PageBoundaryProps {
  // Which page it holds: moving to another one clears the failure.
  page: string;
  children: ReactNode;
}

// A page that fails to draw shows this in its place; without it, the whole window would go blank.
export class PageBoundary extends Component<PageBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidUpdate({ page }: PageBoundaryProps) {
    if (this.state.failed && page !== this.props.page) this.setState({ failed: false });
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <EmptyState
        icon={TriangleAlert}
        title="This page couldn't be shown"
        hint="Something on it went wrong. Your agents are not affected."
        tone="bad"
      >
        <Button onClick={() => this.setState({ failed: false })}>Try again</Button>
      </EmptyState>
    );
  }
}
