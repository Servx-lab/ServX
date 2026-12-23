import { useEffect, useState } from 'react';
import { AutoMedicPipelineUI } from './AutoMedicPipelineUI';
import { useStage } from '../stage/Stage';
import { useDemoRunning, useJolt } from './demo';

export type NodeState = 'healthy' | 'corrupted' | 'resolving' | 'healing';

export const AutoMedicShowcase = () => {
  const [nodeState, setNodeState] = useState<NodeState>('healthy');
  const [errorIndex, setErrorIndex] = useState(0);
  const running = useDemoRunning();
  const stage = useStage();
  const jolt = useJolt();

  // The model beside the panel fails and heals in step with it
  useEffect(() => {
    const failing = nodeState === 'corrupted' || nodeState === 'resolving';
    const healing = nodeState === 'healing';
    stage.set('automedic', {
      heat: failing || healing ? 1 : 0,
      heal: healing ? 1 : 0,
      distort: failing ? 1 : 0,
      shake: failing ? 1 : 0,
      shatter: failing ? 0.12 : 0,
      spin: failing ? 5 : healing ? 2 : 1,
      particles: healing ? 1 : 0,
    });
    if (nodeState === 'corrupted') jolt();
  }, [nodeState, stage, jolt]);

  useEffect(() => {
    if (!running) return;
    
    let timeout: ReturnType<typeof setTimeout>;

    const runLoop = () => {
      // 1. Start Healthy for 4s
      setNodeState('healthy');
      
      timeout = setTimeout(() => {
        // 2. Corrupt for 3s
        setNodeState('corrupted');
        
        timeout = setTimeout(() => {
          // 3. Start resolving animation (cursor moves) for 1.5s
          setNodeState('resolving');
          
          timeout = setTimeout(() => {
            // 4. Healing (click!) for 2.5s
            setNodeState('healing');
            
            timeout = setTimeout(() => {
              // 5. Restart loop and cycle error type
              setErrorIndex(prev => (prev + 1) % 4);
              runLoop();
            }, 2500);
          }, 1500);
        }, 3000);
      }, 4000);
    };

    runLoop();

    return () => {
      clearTimeout(timeout);
    };
  }, [running]);

  return <AutoMedicPipelineUI nodeState={nodeState} errorIndex={errorIndex} />;
};
