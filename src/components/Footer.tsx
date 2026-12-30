import { Facebook, Instagram, Mail, Phone } from "lucide-react";
import { Link } from "react-router-dom";

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-muted/50 border-t border-border mt-20">
      <div className="container py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Brand */}
          <div className="space-y-4">
            <h3>
              <img
                src="/logo.webp"
                alt="Desert Paddleboards"
                width={500}
                height={155}
                loading="lazy"
                className="h-12 w-auto"
              />
            </h3>
            <p className="text-sm text-muted-foreground">
              Floating sound baths, paddleboarding and community events across Arizona.
            </p>
            <div className="flex gap-4">
              <a
                href="https://facebook.com/desertpaddleboards"
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-primary transition-colors"
                aria-label="Facebook"
              >
                <Facebook className="h-5 w-5" />
              </a>
              <a
                href="https://instagram.com/desertpaddleboards"
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-primary transition-colors"
                aria-label="Instagram"
              >
                <Instagram className="h-5 w-5" />
              </a>
              <a
                href="https://tiktok.com/@desertpaddleboards"
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-primary transition-colors"
                aria-label="TikTok"
              >
                <svg className="h-5 w-5 fill-current" viewBox="0 0 24 24">
                  <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"/>
                </svg>
              </a>
            </div>
          </div>

          {/* Book — the experiences people come here for */}
          <div>
            <h4 className="font-semibold text-foreground mb-4">Book</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/locations" className="text-muted-foreground hover:text-primary transition-colors">
                  Floating Sessions
                </Link>
              </li>
              <li>
                <Link to="/phoenix-sound-bath" className="text-muted-foreground hover:text-primary transition-colors">
                  Sound Bath in Phoenix
                </Link>
              </li>
              <li>
                <Link to="/scottsdale-sound-bath" className="text-muted-foreground hover:text-primary transition-colors">
                  Sound Bath in Scottsdale
                </Link>
              </li>
              <li>
                <Link to="/mesa-sound-bath" className="text-muted-foreground hover:text-primary transition-colors">
                  Sound Bath in Mesa
                </Link>
              </li>
              <li>
                <Link to="/calendar" className="text-muted-foreground hover:text-primary transition-colors">
                  Session Calendar
                </Link>
              </li>
              <li>
                <Link to="/community-events" className="text-muted-foreground hover:text-primary transition-colors">
                  Community Events
                </Link>
              </li>
              <li>
                <Link to="/private-events" className="text-muted-foreground hover:text-primary transition-colors">
                  Private Events
                </Link>
              </li>
              <li>
                <Link to="/gift" className="text-muted-foreground hover:text-primary transition-colors">
                  Gift Certificates
                </Link>
              </li>
            </ul>
          </div>

          {/* Everything else */}
          <div>
            <h4 className="font-semibold text-foreground mb-4">More</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/rentals" className="text-muted-foreground hover:text-primary transition-colors">
                  Rentals
                </Link>
              </li>
              <li>
                <Link to="/shop" className="text-muted-foreground hover:text-primary transition-colors">
                  Shop
                </Link>
              </li>
              <li>
                <Link to="/custom-boards" className="text-muted-foreground hover:text-primary transition-colors">
                  Custom Boards
                </Link>
              </li>
              <li>
                <Link to="/about" className="text-muted-foreground hover:text-primary transition-colors">
                  Our Story
                </Link>
              </li>
              <li>
                <Link to="/blog" className="text-muted-foreground hover:text-primary transition-colors">
                  Blog
                </Link>
              </li>
              <li>
                <Link to="/faq" className="text-muted-foreground hover:text-primary transition-colors">
                  FAQ
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="font-semibold text-foreground mb-4">Contact</h4>
            <ul className="space-y-3 text-sm">
              <li>
                <a
                  href="tel:6024560884"
                  className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors"
                >
                  <Phone className="h-4 w-4" />
                  <span>602.456.0884</span>
                </a>
              </li>
              <li>
                <a
                  href="mailto:sarah@desertpaddleboards.com"
                  className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors"
                >
                  <Mail className="h-4 w-4" />
                  <span>sarah@desertpaddleboards.com</span>
                </a>
              </li>
              <li>
                <Link to="/contact" className="text-muted-foreground hover:text-primary transition-colors">
                  Send us a message →
                </Link>
              </li>
              <li className="text-muted-foreground pt-2">
                Based in Mesa, AZ
                <br />
                Serving Arizona
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 pt-8 border-t border-border">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4 text-sm text-muted-foreground">
            <p>© {currentYear} Desert Paddleboards. All rights reserved.</p>
            <div className="flex gap-6">
              <Link to="/privacy">
                <span className="hover:text-primary transition-colors cursor-pointer">
                  Privacy Policy
                </span>
              </Link>
              <Link to="/terms">
                <span className="hover:text-primary transition-colors cursor-pointer">
                  Terms of Service
                </span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
