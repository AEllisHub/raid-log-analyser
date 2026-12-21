import { Component, type ReactNode } from 'react';

/**
 * A safety net: if one section hits a fault (an odd log, an old saved night), only that section shows a notice
 * and the rest of the page carries on. Changing resetKey (a new tab, a new player) tries again.
 */
export class Safe extends Component<{ children: ReactNode; label?: string; resetKey?: string }, { error: Error | null; key?: string }> {
  state: { error: Error | null; key?: string } = { error: null, key: this.props.resetKey };
  static getDerivedStateFromError(error: Error) { return { error }; }
  static getDerivedStateFromProps(props: { resetKey?: string }, state: { error: Error | null; key?: string }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }
  componentDidCatch(error: Error) { console.error('Section failed:', this.props.label || '', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="notice small" role="alert">
        <b>{this.props.label ? `${this.props.label} couldn't be shown.` : "This section couldn't be shown."}</b> The rest of the page still works. Running the night again on Analyse usually fixes it.
        <span className="faint"> ({String(this.state.error.message || this.state.error).slice(0, 140)})</span>{' '}
        <button className="btn small" onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    );
  }
}
