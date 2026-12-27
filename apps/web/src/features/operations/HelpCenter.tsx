import { useState } from 'react';
import { Panel } from '@/components/drawing';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CodeLine } from '@/components/CodeLine';
import { SDK_INSTALL, cliCommand } from './sdk';

export const HelpCenter = () => {
    const [activeTab, setActiveTab] = useState<'what' | 'can' | 'do'>('what');

    const steps = [
        {
            title: 'Generate a PIN',
            body: (
                <p>Pick your repository above and click <strong>Set up maintenance switch</strong>. ServX creates a PIN for it.</p>
            ),
        },
        {
            title: 'Run the CLI initialization command',
            body: (
                <>
                    <p>In the folder of your React app, run the CLI with that PIN. It checks the PIN, that this is a React app, and the connection:</p>
                    <div className="mt-2">
                        <CodeLine text={cliCommand('svx_YOUR_PIN')} copyLabel="Copy CLI initialization command" />
                    </div>
                </>
            ),
        },
        {
            title: 'Install the React SDK package',
            body: (
                <>
                    <p>Install the React SDK in your web app:</p>
                    <div className="mt-2">
                        <CodeLine text={SDK_INSTALL} copyLabel="Copy React SDK install command" />
                    </div>
                </>
            ),
        },
        {
            title: 'Wrap your application',
            body: (
                <p>Wrap your root component in <code className="rounded-sm border bg-secondary px-1 py-0.5 font-mono text-[12px]">&lt;ServXProvider projectKey="YOUR_PIN" /&gt;</code>. Your app then shows a maintenance screen within about 15 seconds of the switch going on.</p>
            ),
        },
        {
            title: 'Add the PIN where your app is hosted',
            body: (
                <p>Your <code className="font-mono text-[12px]">.env</code> file usually stays on your computer. Add the same variable at your host, deploy, and open the live site once. It then shows under <strong>Sites that listen</strong>.</p>
            ),
        },
    ];

    return (
        <Panel
            title="Help Center & Quick Start"
            description="How the maintenance switch, the CLI check and the React SDK fit together."
            className="h-fit"
        >
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'what' | 'can' | 'do')}>
                <TabsList className="w-full overflow-x-auto">
                    <TabsTrigger value="what">What is this?</TabsTrigger>
                    <TabsTrigger value="can">What can it do?</TabsTrigger>
                    <TabsTrigger value="do">What do I do?</TabsTrigger>
                </TabsList>

                <TabsContent value="what" className="mt-4 flex flex-col gap-3 text-sm leading-relaxed">
                    <p>
                        The <strong>maintenance switch</strong> puts your connected apps into maintenance mode, and takes them out again, from this page.
                    </p>
                    <p>
                        Your app checks the switch with a <strong>PIN</strong>. The PIN can only read the switch; flipping it takes your ServX sign-in. No tokens, passwords or server keys are shared.
                    </p>
                    <div className="rounded-sm border bg-secondary p-3">
                        <p className="font-medium">How it connects</p>
                        <p className="mt-1 font-mono text-[12px] text-muted-foreground">
                            ServX ➔ status by PIN ➔ your app, checked every 15 seconds
                        </p>
                    </div>
                </TabsContent>

                <TabsContent value="can" className="mt-4 flex flex-col gap-3 text-sm leading-relaxed">
                    <p>
                        By integrating the <code className="font-mono text-[12px]">@servx/cli</code> and <code className="font-mono text-[12px]">@servx/react</code> SDK into your repository, you can:
                    </p>
                    <ul className="list-disc space-y-2 pl-5">
                        <li>
                            <strong>Maintenance switch:</strong> Take your app down for maintenance, or bring it back, from here. Open pages follow within about 15 seconds.
                        </li>
                        <li>
                            <strong>Safe if ServX is away:</strong> Your app keeps the state it has. It never closes, or opens, because ServX did not answer.
                        </li>
                        <li>
                            <strong>Teammates:</strong> Under Administration you choose who else may flip a switch.
                        </li>
                        <li>
                            <strong>Safe to flip:</strong> The switch stays locked until the CLI has confirmed the repository is connected.
                        </li>
                    </ul>
                </TabsContent>

                <TabsContent value="do" className="mt-4 flex flex-col gap-4 text-sm leading-relaxed">
                    <p>Follow these 5 steps to connect an app:</p>
                    <ol className="flex flex-col">
                        {steps.map((step, i) => (
                            <li key={step.title} className="flex items-start gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
                                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-sm border bg-background font-mono text-[11px] text-muted-foreground">{i + 1}</span>
                                <div className="min-w-0 flex-1">
                                    <h4 className="font-medium">{step.title}</h4>
                                    <div className="mt-1 text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground">{step.body}</div>
                                </div>
                            </li>
                        ))}
                    </ol>
                </TabsContent>
            </Tabs>
        </Panel>
    );
};
