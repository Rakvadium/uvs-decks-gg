"use client";

import { PageHeading } from "@/components/ui/typography-headings";
import { LoadingState } from "@/components/ui/loading-state";
import { Panel } from "@/components/ui/panel";
import { useState, useEffect, useOptimistic, useTransition, useCallback, useRef } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { useRouter } from "next/navigation";
import { useColorScheme, COLOR_SCHEMES, CHROME_OPTIONS } from "@/lib/theme";
import type {
  AppearanceModePair,
  ChromeVariant,
  ThemePreference,
} from "@/lib/theme/appearance-types";
import { DEFAULT_CUSTOM_BRAND } from "@/lib/theme/appearance-types";
import * as m from "framer-motion/m";
import { usePrefersReducedMotion } from "@/lib/reduced-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { FieldError } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { OptionTile } from "@/components/ui/option-tile";
import { Switch } from "@/components/ui/switch";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { User, Palette, Moon, Sun, Monitor, ArrowLeft, Check, Mail, AtSign, Shield, Calendar, Sparkles, Filter, ChevronDown, Terminal } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { validateUsername } from "@shared/username";
import Image from "next/image";
import {
  FloatingBackPill,
  FloatingPageBar,
  FloatingPageLayout,
  FloatingPageTitle,
} from "@/components/shell/floating-page-bar";
import { UserAvatar } from "@/components/user-avatar";
import {
  AVATAR_SYMBOLS,
  isAvatarSymbolPath,
  normalizeAvatarImagePath,
} from "@/lib/user-avatar";
import { SettingsAuthRequiredState } from "./auth-required-state";
import { Spinner } from "@/components/ui/spinner";

const MODE_OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  icon: typeof Sun;
}[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

function pickerHex(hex: string) {
  const m = /^#([0-9a-fA-F]{6})/.exec(hex.trim());
  return m ? `#${m[1]}` : "#000000";
}

function ModePairPickers({
  title,
  pair,
  onChange,
  dense,
}: {
  title?: string;
  pair: AppearanceModePair;
  onChange: (next: AppearanceModePair) => void;
  dense?: boolean;
}) {
  const bump = (
    side: keyof AppearanceModePair,
    key: "primary" | "secondary",
    value: string,
  ) =>
    onChange({
      ...pair,
      [side]: { ...pair[side], [key]: pickerHex(value) },
    });

  return (
    <div
      className={cn(
        "rounded-lg border border-border/50 p-4 space-y-3",
        dense && "border-0 p-0",
      )}
    >
      {title ? <p className="text-sm font-medium">{title}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <p className="chrome-label-case text-xs text-muted-foreground">Light</p>
          <ColorSwatchRow
            label="Primary"
            value={pair.light.primary}
            onChange={(next) => bump("light", "primary", next)}
          />
          <ColorSwatchRow
            label="Secondary"
            value={pair.light.secondary}
            onChange={(next) => bump("light", "secondary", next)}
          />
        </div>
        <div className="space-y-2">
          <p className="chrome-label-case text-xs text-muted-foreground">Dark</p>
          <ColorSwatchRow
            label="Primary"
            value={pair.dark.primary}
            onChange={(next) => bump("dark", "primary", next)}
          />
          <ColorSwatchRow
            label="Secondary"
            value={pair.dark.secondary}
            onChange={(next) => bump("dark", "secondary", next)}
          />
        </div>
      </div>
    </div>
  );
}

function ColorSwatchRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const safePick = pickerHex(value);
  return (
    <div className="flex items-center gap-2">
      <Label className="w-24 shrink-0 text-xs font-normal text-muted-foreground">{label}</Label>
      <input
        aria-label={`${label} color`}
        type="color"
        className="h-9 w-12 cursor-pointer rounded-md border border-input bg-background"
        value={safePick}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export default function SettingsPageClient() {
  const prefersReducedMotion = usePrefersReducedMotion();
  const router = useRouter();
  const user = useQuery(api.user.currentUser);
  const billing = useQuery(api.billing.getMyBilling);
  const updateProfile = useMutation(api.user.updateProfile);
  const setProfanityFilterEnabled = useMutation(api.user.setProfanityFilterEnabled);
  const [, startProfanityFilterTransition] = useTransition();
  const [profanityFilterOptimistic, setProfanityFilterOptimistic] = useOptimistic(
    user?.profanityFilterEnabled ?? true,
    (_state, next: boolean) => next,
  );
  const onProfanityFilterChange = useCallback(
    (next: boolean) => {
      if (!user) return;
      const before = user.profanityFilterEnabled;
      startProfanityFilterTransition(() => {
        setProfanityFilterOptimistic(next);
      });
      void (async () => {
        try {
          await setProfanityFilterEnabled({ enabled: next });
          toast.success(
            next
              ? "You’ll see filtered text in community content where supported"
              : "You’ll see unfiltered text where the app supports it",
          );
        } catch {
          startProfanityFilterTransition(() => {
            setProfanityFilterOptimistic(before);
          });
          toast.error("Couldn’t update language filter");
        }
      })();
    },
    [user, setProfanityFilterEnabled, setProfanityFilterOptimistic, startProfanityFilterTransition],
  );
  const {
    theme,
    setTheme,
    resolvedTheme,
    colorSource,
    colorPreset,
    isCustomAppearance,
    setAppearancePreset,
    setAppearanceCustom,
    touchAppearanceCustom,
    chrome,
    setChrome,
  } = useColorScheme();

  const [username, setUsername] = useState("");
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const usernameInputRef = useRef<HTMLInputElement>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    if (user) {
      setUsername(user.username || "");
      setImageUrl(normalizeAvatarImagePath(user.image));
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      const usernameChanged = username !== (user.username || "");
      const imageChanged =
        normalizeAvatarImagePath(imageUrl) !==
        normalizeAvatarImagePath(user.image);
      setHasChanges(usernameChanged || imageChanged);
    }
  }, [username, imageUrl, user]);

  useEffect(() => {
    if (!user) return;
    if (typeof window === "undefined") return;
    if (window.location.hash !== "#appearance") return;
    queueMicrotask(() => {
      document.getElementById("appearance")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [user]);

  useEffect(() => {
    if (!hasChanges) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasChanges]);

  const handleBack = () => {
    if (
      hasChanges &&
      !window.confirm("You have unsaved profile changes. Leave without saving?")
    ) {
      return;
    }
    router.back();
  };

  const handleSaveProfile = async () => {
    const error = validateUsername(username);
    setUsernameError(error);
    if (error) {
      usernameInputRef.current?.focus();
      return;
    }
    setIsSaving(true);
    try {
      await updateProfile({
        username: username.trim(),
        image: normalizeAvatarImagePath(imageUrl) || undefined,
      });
      toast.success("Profile updated successfully");
      setHasChanges(false);
    } catch {
      toast.error("Couldn’t update profile. Check your username and image URL, then try again.");
    } finally {
      setIsSaving(false);
    }
  };

  if (user === undefined) {
    return (
      <LoadingState size="lg" className="h-full" />
    );
  }

  if (user === null) {
    return (
      <FloatingPageLayout
        bar={
          <FloatingPageBar
            left={
              <>
                <FloatingBackPill onClick={() => router.back()} label="Go back" />
                <FloatingPageTitle>Settings</FloatingPageTitle>
              </>
            }
          />
        }
      >
        <div className="mx-auto w-full max-w-3xl">
          <div className="mb-6 md:hidden">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => router.back()}
              aria-label="Go back"
              className="mb-4 text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </div>
          <SettingsAuthRequiredState />
        </div>
      </FloatingPageLayout>
    );
  }

  const memberSince = new Date(user._creationTime).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <FloatingPageLayout
      bar={
        <FloatingPageBar
          left={
            <>
              <FloatingBackPill onClick={handleBack} label="Go back" />
              <FloatingPageTitle>Settings</FloatingPageTitle>
            </>
          }
        />
      }
    >
      <div className="mx-auto w-full max-w-3xl">
        <m.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.3 }}
          className="mb-8 md:hidden"
        >
          <Button
            variant="ghost"
            size="icon"
            onClick={handleBack}
            aria-label="Go back"
            className="mb-4 text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
              <User className="h-6 w-6 text-primary" />
            </div>
            <div>
              <PageHeading size="md">Settings</PageHeading>
              <p className="text-muted-foreground">
                Manage your account and preferences
              </p>
            </div>
          </div>
        </m.div>

        <div className="space-y-6">
          <m.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: prefersReducedMotion ? 0 : 0.1, duration: prefersReducedMotion ? 0 : 0.3 }}
          >
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <User className="h-5 w-5 text-primary" />
                  Profile
                </CardTitle>
                <CardDescription>
                  Your public profile information
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-start gap-6">
                  <UserAvatar
                    username={username || user.username}
                    image={imageUrl}
                    alt={username || user.username || "User"}
                    className="h-20 w-20 border-2 border-muted"
                    fallbackClassName="bg-primary/10 text-2xl font-medium text-primary"
                  />
                  <div className="flex-1 space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="username" className="flex items-center gap-2">
                        <AtSign className="h-4 w-4 text-muted-foreground" />
                        Username
                      </Label>
                      <Input
                        ref={usernameInputRef}
                        id="username"
                        value={username}
                        onChange={(e) => {
                          setUsername(e.target.value);
                          setUsernameError(null);
                        }}
                        placeholder="Enter your username"
                        aria-invalid={usernameError ? true : undefined}
                        aria-describedby={usernameError ? "username-error" : undefined}
                      />
                      {usernameError ? <FieldError id="username-error">{usernameError}</FieldError> : null}
                    </div>
                  </div>
                </div>

                <div className="space-y-3 border-t pt-4">
                  <Label className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-muted-foreground" />
                    Avatar Symbol
                  </Label>
                  <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
                    {AVATAR_SYMBOLS.map((symbol) => {
                      const selected =
                        normalizeAvatarImagePath(imageUrl) === symbol.path;
                      return (
                        <OptionTile
                          key={symbol.id}
                          selected={selected}
                          onClick={() => setImageUrl(symbol.path)}
                          className="group relative flex flex-col items-center gap-2 p-3"
                        >
                          <div className="relative h-10 w-10">
                            <Image
                              src={symbol.path}
                              alt={symbol.name}
                              fill
                              className="object-contain"
                            />
                          </div>
                          <span className="text-xs font-medium">{symbol.name}</span>
                          {selected && (
                            <div className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                              <Check className="h-3 w-3" />
                            </div>
                          )}
                        </OptionTile>
                      );
                    })}
                  </div>
                  {imageUrl && !isAvatarSymbolPath(imageUrl) && (
                    <p className="text-xs text-muted-foreground">
                      You have a custom avatar. Select a symbol above to change it.
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between border-t pt-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Mail className="h-4 w-4" />
                      {user.email || "No email set"}
                    </div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Calendar className="h-4 w-4" />
                      Member since {memberSince}
                    </div>
                    {user.role && (
                      <div className="flex items-center gap-2 text-sm">
                        <Shield className="h-4 w-4 text-primary" />
                        <span className="font-medium text-primary">{user.role}</span>
                      </div>
                    )}
                  </div>
                  <Button
                    onClick={handleSaveProfile}
                    disabled={!hasChanges || isSaving}
                    className="gap-2"
                  >
                    {isSaving ? (
                      <Spinner />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    Save Changes
                  </Button>
                </div>
              </CardContent>
            </Card>
          </m.div>

          <m.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: prefersReducedMotion ? 0 : 0.15, duration: prefersReducedMotion ? 0 : 0.3 }}
          >
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Filter className="h-5 w-5 text-primary" />
                  Community content
                </CardTitle>
                <CardDescription>
                  How text from others is shown in feeds, lists, and social surfaces
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <Label htmlFor="profanity-filter" className="text-base">
                      Filter strong language in community content
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      Affects <span className="font-medium text-foreground">display</span> on your device: you see masked or softened wording where the app supports it.{" "}
                      <span className="font-medium text-foreground">Publishing</span> public or team-visible text is handled separately and may add server checks later.
                    </p>
                  </div>
                  <Switch
                    id="profanity-filter"
                    className="shrink-0 mt-0.5"
                    checked={profanityFilterOptimistic}
                    onCheckedChange={onProfanityFilterChange}
                  />
                </div>
              </CardContent>
            </Card>
          </m.div>

          <m.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: prefersReducedMotion ? 0 : 0.2, duration: prefersReducedMotion ? 0 : 0.3 }}
          >
            <Card id="appearance" className="scroll-mt-28">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Palette className="h-5 w-5 text-primary" />
                  Appearance
                </CardTitle>
                <CardDescription>
                  Mode affects light or dark palettes. Colors and chrome are chosen independently.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-3">
                  <Label>Appearance mode</Label>
                  <div className="flex flex-wrap gap-2">
                    {MODE_OPTIONS.map(({ value: modeValue, label, icon: Icon }) => (
                      <Button
                        key={modeValue}
                        type="button"
                        variant={theme === modeValue ? "default" : "outline"}
                        size="sm"
                        className="gap-2"
                        onClick={() => setTheme(modeValue)}
                      >
                        <Icon className="h-4 w-4" />
                        {label}
                      </Button>
                    ))}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Now showing{" "}
                    <span className="font-medium text-foreground">
                      {resolvedTheme === "dark" ? "dark" : "light"}
                    </span>
                    {theme === "system" ? ", following your device." : "."}
                  </p>
                </div>

                <div className="space-y-3 border-t pt-4">
                  <Label className="flex items-center gap-2">
                    <Palette className="h-4 w-4 text-muted-foreground" />
                    Color palette
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Presets adjust semantic colors only. Switching palette does not change chrome or mode.
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {COLOR_SCHEMES.map((scheme) => {
                      const active = colorPreset === scheme.value;
                      return (
                        <OptionTile
                          key={scheme.value}
                          selected={active}
                          onClick={() =>
                            void setAppearancePreset(scheme.value)
                          }
                          className="group relative p-3 text-left"
                        >
                          <div className="flex items-center gap-2">
                            <div
                              className={cn(
                                "h-4 w-4 rounded-full ring-2 ring-offset-2 ring-offset-background transition-colors",
                                active
                                  ? "bg-(--selected-fg) ring-(--selected-border)"
                                  : "bg-muted ring-transparent group-hover:ring-muted",
                              )}
                            />
                            <span className="text-sm font-medium">{scheme.label}</span>
                          </div>
                        </OptionTile>
                      );
                    })}
                    <OptionTile
                      selected={isCustomAppearance}
                      onClick={() =>
                        void setAppearanceCustom(
                          colorSource.kind === "custom"
                            ? colorSource.custom
                            : { fallback: DEFAULT_CUSTOM_BRAND },
                        )
                      }
                      className="group relative col-span-2 p-3 text-left sm:col-span-1"
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className={cn(
                            "h-4 w-4 rounded-full ring-2 ring-offset-2 ring-offset-background transition-colors",
                            isCustomAppearance
                              ? "bg-(--selected-fg) ring-(--selected-border)"
                              : "bg-muted ring-transparent group-hover:ring-muted",
                          )}
                        />
                        <span className="text-sm font-medium">Custom</span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Choose primary and secondary for light and dark.
                      </p>
                    </OptionTile>
                  </div>
                </div>

                {colorSource.kind === "custom" ? (
                  <div className="space-y-4 border-t pt-4">
                    <ModePairPickers
                      title="Shared palette"
                      pair={colorSource.custom.fallback}
                      onChange={(next) =>
                        touchAppearanceCustom((draft) => ({ ...draft, fallback: next }))
                      }
                    />
                    <Collapsible>
                      <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-lg border border-border/50 px-3 py-2 text-left text-sm font-medium hover:bg-muted/60 [&[data-state=open]_svg:first-child]:rotate-180">
                        <ChevronDown className="h-4 w-4 shrink-0 transition-transform" />
                        Per-chrome color overrides
                        <Badge size="sm" variant="secondary" className="ml-auto">
                          Advanced
                        </Badge>
                      </CollapsibleTrigger>
                      <CollapsibleContent className="space-y-3 pt-3">
                        <p className="text-sm text-muted-foreground">
                          Optional palettes when a specific chrome is active. Clearing a row falls back to the shared palette.
                        </p>
                        <div className="space-y-4">
                          {CHROME_OPTIONS.map((opt) => {
                            const customDraft = colorSource.custom;
                            const pairForChrome =
                              customDraft.byChrome?.[opt.id] ?? customDraft.fallback;
                            const hasOverride = Boolean(customDraft.byChrome?.[opt.id]);

                            return (
                              <Panel key={opt.id} className="space-y-2 p-3">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="text-sm font-medium">{opt.label}</p>
                                      {hasOverride ? (
                                        <Badge size="sm" variant="outline">
                                          Override
                                        </Badge>
                                      ) : (
                                        <span className="chrome-label-case text-[10px] text-muted-foreground">
                                          inherits shared palette
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-muted-foreground">{opt.description}</p>
                                  </div>
                                  {hasOverride ? (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() =>
                                        touchAppearanceCustom((draft) => {
                                          if (!draft.byChrome?.[opt.id]) return draft;
                                          const rest = { ...draft.byChrome };
                                          delete rest[opt.id];
                                          return {
                                            ...draft,
                                            byChrome:
                                              Object.keys(rest).length > 0 ? rest : undefined,
                                          };
                                        })
                                      }
                                    >
                                      Clear
                                    </Button>
                                  ) : null}
                                </div>
                                <ModePairPickers
                                  dense
                                  pair={pairForChrome}
                                  onChange={(next) =>
                                    touchAppearanceCustom((draft) => ({
                                      ...draft,
                                      byChrome: { ...draft.byChrome, [opt.id]: next },
                                    }))
                                  }
                                />
                              </Panel>
                            );
                          })}
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  </div>
                ) : null}

                <div className="space-y-3 border-t pt-4">
                  <Label className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-muted-foreground" />
                    Chrome
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Chrome adjusts shape, typography, shadows, and motion accents. It does not pick your hues.
                  </p>
                  <Select
                    value={chrome}
                    onValueChange={(value) => void setChrome(value as ChromeVariant)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select chrome" />
                    </SelectTrigger>
                    <SelectContent>
                      {CHROME_OPTIONS.map((opt) => (
                        <SelectItem key={opt.id} value={opt.id}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-sm text-muted-foreground">
                    {CHROME_OPTIONS.find((opt) => opt.id === chrome)?.description}
                  </p>
                </div>
              </CardContent>
            </Card>
          </m.div>

          <m.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.25, delay: 0.12 }}
          >
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Terminal className="h-5 w-5 text-primary" />
                    <CardTitle>Subscription &amp; MCP Access</CardTitle>
                  </div>
                  {billing ? (
                    <Badge tone={billing.entitlement.effectivePlan === "pro" ? "success" : "secondary"}>
                      {billing.entitlement.effectivePlan === "pro" ? "Pro" : "Free"}
                    </Badge>
                  ) : null}
                </div>
                <CardDescription>
                  Manage your Pro subscription and read/write permissions for connected AI agents.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  {billing?.entitlement.canUseMcpWrite
                    ? "Full read and write MCP access is active on your account."
                    : "Free read-only MCP access is included. Upgrade to Pro to unlock edits via MCP."}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push("/billing")}
                >
                  Manage Billing
                </Button>
              </CardContent>
            </Card>
          </m.div>
        </div>
      </div>
    </FloatingPageLayout>
  );
}

