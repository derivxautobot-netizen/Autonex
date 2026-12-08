import { IBM_Plex_Sans } from "next/font/google";
import "./globals.css";
const font = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"] });
export const metadata = { title: "Autonex | Trading tools for Deriv", description: "Live digit analysis and automated bots for Deriv volatility indices." };
export default function RootLayout({ children }) {
  return (<html lang="en"><body className={font.className}>{children}</body></html>);
}
