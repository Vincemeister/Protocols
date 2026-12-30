import { Photo } from "@/components/ui/Photo";
import { getWall } from "@/lib/data/front";
import "./product-wall.css";

// The product wall behind sign-in and check-your-email (brand book, Motion):
// full-width rows of square product photos drifting sideways, alternate rows
// in opposite directions, under the scrim. Five rows on a phone, four on a
// desktop. Decoration only: which products is decided in front.ts.
const SECONDS = [120, 95, 130, 105, 140];

export async function ProductWall() {
  const rows = await getWall();
  return (
    <>
      <div className="wall" aria-hidden="true">
        {rows.map((row, i) => (
          <div key={i} className="wall-row">
            {/* The tiles repeat (three sets, the track slides by one) so the loop has no seam on wide screens. */}
            <div className="wall-track" style={{ animationDuration: `${SECONDS[i]}s` }}>
              {[...row, ...row, ...row].map((src, j) => (
                <div key={j} className="wall-tile">
                  {/* Eager, because a picture that waits would pop in as its tile drifts into sight; low, so the form comes first. */}
                  <Photo src={src} widths={[200, 480]} sizes="240px" eager fetchPriority="low" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="wall-scrim" aria-hidden="true" />
    </>
  );
}
