import { GitPullRequest } from "lucide-react";
import ribbon from "../../assets/wrap-ribbon.webp";
import "./hero.css";

export function WrapHero({ year }: { year: number }) {
  return (
    <header className="wrap-edition">
      <div className="wrap-edition-masthead">
        <span><GitPullRequest size={15} strokeWidth={1.8} aria-hidden="true" /> Year in review</span>
        <i aria-hidden="true" />
        <time dateTime={`${year}-12`}>December {year}</time>
      </div>
      <div className="wrap-edition-body">
        <div className="wrap-edition-type">
          <h1><span>GitHub</span>{" "}<em>Wrap</em></h1>
        </div>
        <img className="wrap-edition-ribbon" src={ribbon} alt="" width="1200" height="800" decoding="async" />
        <p className="wrap-edition-description">Your commits, collaborations and side quests, told through a year of GitHub activity.</p>
      </div>
    </header>
  );
}
