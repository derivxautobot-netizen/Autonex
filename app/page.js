import Link from "next/link";
import { loginUrl } from "../lib/deriv";
export default function Home() {
  return (
    <main className="wrap">
      <header className="top"><b className="logo">Autonex</b><Link className="btn" href="/dashboard">Open dashboard</Link></header>
      <section className="hero">
        <h1>Read the ticks. Automate the trade.</h1>
        <p>Autonex connects to your Deriv account and gives you live last-digit analysis plus bots for even/odd, over/under, differs and rise/fall on volatility indices.</p>
        <a className="btn primary" href={loginUrl()}>Log in with Deriv</a>
        <p className="muted small">Start on a demo account. Your token stays in your browser and is never stored on our servers.</p>
      </section>
      <p className="risk">Trading derivatives is risky and you can lose your whole stake. Signals describe recent price behaviour and do not predict the next tick. Autonex is an independent tool and is not part of Deriv.</p>
    </main>
  );
}
