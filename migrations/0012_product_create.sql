-- Let an admin create a sellable product/experience in the staff tool, and hold
-- the extra fields a public /locations page needs (filled in when a product is
-- published to the website). Phase 1 uses the sellable fields; slug/summary/
-- image_url/listed_public are for the public-page build (Phase 2).
ALTER TABLE products ADD COLUMN slug          TEXT;
ALTER TABLE products ADD COLUMN summary       TEXT;
ALTER TABLE products ADD COLUMN image_url     TEXT;
ALTER TABLE products ADD COLUMN city          TEXT;
ALTER TABLE products ADD COLUMN address       TEXT;
ALTER TABLE products ADD COLUMN listed_public INTEGER NOT NULL DEFAULT 0;

-- One public slug per org (NULLs allowed for unlisted products).
CREATE UNIQUE INDEX idx_products_slug ON products(org_id, slug) WHERE slug IS NOT NULL;
