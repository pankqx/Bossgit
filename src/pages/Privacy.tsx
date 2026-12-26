import { Link } from 'react-router-dom'

export default function Privacy() {
  return (
    <div className="gutter max-w-[800px] mx-auto pt-14">
      <div className="eyebrow mb-3">Privacy</div>
      <h1 className="font-display font-extrabold text-[clamp(2.4rem,5vw,4rem)] leading-[0.95] tracking-[-0.04em]">Your progress stays on your device.</h1>
      <div className="mt-8 prose-bg">
        <p>BossGit has no accounts, no adverts, no analytics and no tracking cookies. It does not send your progress, your commands or your repositories anywhere.</p>
        <h2>What is stored, and where</h2>
        <ul>
          <li><strong>Your progress</strong> (lessons, missions, quiz answers, Git gym cards, XP, streak and the name you type for your certificate) is saved in this browser's local storage under the key <code>bossgit-progress-v1</code>.</li>
          <li><strong>Your theme choice</strong> is saved under <code>bossgit-theme</code>.</li>
          <li><strong>The lab repositories</strong> are saved in this browser's IndexedDB, so the playground survives a reload.</li>
          <li><strong>A copy of the site itself</strong> (its pages, scripts and fonts, not anything about you) is kept in this browser's cache after your first visit, so the course works with no internet connection.</li>
        </ul>
        <p>Fonts and every other file are served from the same place as the site. No third-party scripts are loaded.</p>
        <h2>Hosting</h2>
        <p>The site is hosted on GitHub Pages. Like any web host, GitHub may keep standard server logs, such as your IP address, when your browser downloads the site. See GitHub's privacy statement for details.</p>
        <h2>Your control</h2>
        <ul>
          <li>Export a backup or reset everything on the <Link to="/me">progress page</Link>.</li>
          <li>Clearing this site's data in your browser settings removes everything BossGit stored.</li>
        </ul>
        <p>Questions? Open an issue on the project's GitHub page.</p>
      </div>
    </div>
  )
}
