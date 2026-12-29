import { Component, type ErrorInfo, type ReactNode } from 'react';
import { StartupScreen } from './Feedback';

type State = { error: Error | null };

export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Trackly application error', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <StartupScreen
          stage="Trackly could not start"
          error={this.state.error.message}
          onRetry={() => window.location.reload()}
        />
      );
    }
    return this.props.children;
  }
}
