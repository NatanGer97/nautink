import { Tabs, TabsContent, TabsList, TabsTrigger } from '../src/components/tabs.tsx';

import type { Meta, StoryObj } from '@storybook/react-vite';

const meta: Meta<typeof Tabs> = { title: 'Components/Tabs', component: Tabs };
export default meta;

type Story = StoryObj<typeof Tabs>;

export const Default: Story = {
  render: () => (
    <Tabs defaultValue="agent" className="w-80">
      <TabsList className="h-11 border-b">
        <TabsTrigger value="agent">Agent</TabsTrigger>
        <TabsTrigger value="details">Details</TabsTrigger>
      </TabsList>
      <TabsContent value="agent" className="p-4">
        The conversation
      </TabsContent>
      <TabsContent value="details" className="p-4">
        The selected shape
      </TabsContent>
    </Tabs>
  ),
};
