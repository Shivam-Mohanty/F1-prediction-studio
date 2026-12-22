import { OrbitHero, type HeroNavTarget } from '../components/ui/orbit-cards-hero';

interface HeroPageProps {
  onNavigate: (target: HeroNavTarget) => void;
}

export function HeroPage({ onNavigate }: HeroPageProps) {
  return (
    <div className="min-h-screen w-full bg-black">
      <OrbitHero onNavigate={onNavigate} />
    </div>
  );
}
