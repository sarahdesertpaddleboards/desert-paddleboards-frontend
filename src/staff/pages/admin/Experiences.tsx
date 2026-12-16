import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { staffApi, type BookingProduct, type ProductInput } from "../../api";
import { errMessage, money } from "../../format";
import { useStaff } from "../../StaffContext";

/**
 * Experiences = the sellable catalog. Create a new one here and it's instantly
 * available in the "Sell tickets online" picker on the event form, so you can
 * put it on sale (share link + public calendar) right away. Tick "List on the
 * website" to also give it its own Google-indexed /locations page (appears after
 * the next site rebuild).
 */
export default function AdminExperiences() {
  const { staff: me } = useStaff();
  const [products, setProducts] = useState<BookingProduct[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await staffApi.admin.bookingProducts();
      setProducts(res.products);
    } catch (err) {
      setError(errMessage(err, "Couldn't load experiences."));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!me) return null;
  if (me.role !== "admin") return <p className="text-sm text-muted-foreground">Admins only.</p>;

  return (
    <div className="space-y-6">
      <div>
        <Link to="/staff/admin/shifts" className="text-sm text-brand hover:underline">
          ← Schedule
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-brand-dark sm:text-3xl">Experiences</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The things you sell online — each with its price, seats and venue. Add one here, then pick it under{" "}
          <strong>Sell tickets on the website</strong> when you post an event. A customer can then book &amp; pay through the share
          link or the public calendar.
        </p>
      </div>

      {notice ? <p className="text-sm text-brand">{notice}</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {adding ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Add an experience</CardTitle>
            <CardDescription>Tax and the online booking fee are added at checkout automatically.</CardDescription>
          </CardHeader>
          <CardContent>
            <ExperienceForm
              onCancel={() => setAdding(false)}
              onSave={async (input) => {
                const { product } = await staffApi.admin.createBookingProduct(input);
                setAdding(false);
                setNotice(`${product.title} added. Pick it under “Sell tickets on the website” when you post an event.`);
                await load();
              }}
            />
          </CardContent>
        </Card>
      ) : (
        <Button onClick={() => setAdding(true)}>Add an experience</Button>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            All experiences {products ? <span className="text-muted-foreground">({products.length})</span> : null}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!products ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">Loading…</p>
          ) : products.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">None yet. Add one above.</p>
          ) : (
            <ul className="divide-y divide-border">
              {products.map((p) => (
                <li key={p.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">{p.title}</p>
                    <p className="text-muted-foreground">
                      {[p.venueKey, p.city].filter(Boolean).join(" · ") || "No venue set"}
                    </p>
                  </div>
                  <div className="text-sm text-muted-foreground sm:text-right">
                    <p>
                      <span className="font-semibold text-foreground">{money(p.priceCents)}</span> / ticket
                    </p>
                    {p.capacityDefault != null ? <p className="text-xs">{p.capacityDefault} seats default</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ExperienceForm({ onSave, onCancel }: { onSave: (input: ProductInput) => Promise<void>; onCancel: () => void }) {
  const [title, setTitle] = useState("");
  const [venue, setVenue] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [price, setPrice] = useState("");
  const [seats, setSeats] = useState("");
  const [waiver, setWaiver] = useState(true);
  const [listed, setListed] = useState(false);
  const [summary, setSummary] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const priceCents = Math.round(Number(price.replace(/[$,\s]/g, "")) * 100);
    if (!Number.isFinite(priceCents) || priceCents < 0) {
      setError("Set a ticket price (0 or more).");
      return;
    }
    if (listed && !address.trim()) {
      setError("Add the venue address so the public page can show a map and directions.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave({
        title: title.trim(),
        venueKey: venue.trim() || null,
        city: city.trim() || null,
        address: address.trim() || null,
        priceCents,
        capacityDefault: seats.trim() ? Number(seats) : null,
        waiverRequired: waiver,
        listedPublic: listed,
        summary: listed ? summary.trim() || null : null,
        imageUrl: listed ? imageUrl.trim() || null : null,
      });
    } catch (err) {
      setError(errMessage(err, "That didn't save."));
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <div className="space-y-2">
        <Label htmlFor="ex-title">Name</Label>
        <Input id="ex-title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Floating Soundbath at Mountain Bridge" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="ex-venue">Venue</Label>
          <Input id="ex-venue" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Mountain Bridge" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ex-city">City</Label>
          <Input id="ex-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Mesa" />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="ex-address">Address (optional)</Label>
        <Input id="ex-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street address — used later for the website page &amp; map" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="ex-price">Price per ticket</Label>
          <div className="relative">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
            <Input id="ex-price" inputMode="decimal" required className="pl-6" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="75" />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="ex-seats">Seats (default)</Label>
          <Input id="ex-seats" type="number" min={1} max={500} value={seats} onChange={(e) => setSeats(e.target.value)} placeholder="e.g. 20" />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-[#1f3a4d]" checked={waiver} onChange={(e) => setWaiver(e.target.checked)} />
        <span>Customers must accept the liability waiver at checkout</span>
      </label>

      <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[#1f3a4d]" checked={listed} onChange={(e) => setListed(e.target.checked)} />
          <span>
            <span className="font-medium">List this on the website</span>
            <span className="block text-xs text-muted-foreground">
              Gives it its own Google-indexed <code>/locations</code> page with a map and in-site booking. Appears after the next site
              rebuild. Leave off for a one-off or private event — it still sells through its share link.
            </span>
          </span>
        </label>
        {listed ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="ex-summary">Short description (for the page)</Label>
              <textarea
                id="ex-summary"
                rows={3}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="A sentence or two about this experience — shown on the page and in search results."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ex-image">Photo URL (optional)</Label>
              <Input id="ex-image" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://… — a hero photo for the page" />
            </div>
          </>
        ) : null}
      </div>

      <p className="text-xs text-muted-foreground">Sales tax (5.6%) and the online booking fee are added at checkout. You can change these per experience later.</p>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Add experience"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
