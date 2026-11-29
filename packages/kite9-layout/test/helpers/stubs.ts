/**
 * Minimal Diagram / ConnectedRectangular / Connection stubs for RHD unit tests.
 * Enough surface for GroupPhase + DirectionLayoutStrategy without DOM.
 */

import { BorderTraversal, DiagramElementType, Dimension, Layout, gridContainerPosition } from "@kite9/model";
import type {
  Connected,
  ConnectedRectangular,
  Connection,
  ContainerPosition,
  Diagram,
  DiagramElement,
  Direction,
  Rectangular,
  RouteRenderingInformation,
  Temporary,
} from "@kite9/model";
type StubConnected = ConnectedRectangular & {
  _links: Connection[];
  _temps: Temporary[];
  _container: Rectangular | null;
};

type StubDiagram = Diagram & {
  _contents: ConnectedRectangular[];
  _connections: Connection[];
  _temps: Temporary[];
};

function compareById(a: DiagramElement, b: DiagramElement): number {
  const ai = a.getID();
  const bi = b.getID();
  return ai < bi ? -1 : ai > bi ? 1 : 0;
}

export function stubConnected(
  id: string,
  opts?: {
    layout?: Layout | null;
    x?: readonly [number, number];
    y?: readonly [number, number];
  },
): StubConnected {
  const links: Connection[] = [];
  const temps: Temporary[] = [];
  const self = {
    _links: links,
    _temps: temps,
    _container: null as Rectangular | null,
    getID: () => id,
    getType: () => DiagramElementType.CONNECTED_RECTANGULAR as const,
    getParent: () => self._container,
    getDepth: () => (self._container ? self._container.getDepth() + 1 : 1),
    getContainer: () => self._container,
    getContents: () => self._temps as unknown as DiagramElement[],
    addTemporaryContent: (t: Temporary) => {
      self._temps.push(t);
    },
    getTraversalRule: (_d: Direction) => BorderTraversal.PREVENT,
    getLayout: () => opts?.layout ?? null,
    getGridColumns: () => 0,
    getGridRows: () => 0,
    deepContains: (d: DiagramElement) => d === self,
    getRenderingInformation: () => ({}) as never,
    getContainerPosition: (d: Dimension): ContainerPosition | null => {
      const span = d === Dimension.H ? opts?.x : opts?.y;
      return span ? gridContainerPosition(span[0], span[1]) : null;
    },
    compareTo: (other: DiagramElement) => compareById(self, other),
    getLinks: () => self._links,
    isConnectedDirectlyTo: (c: Connected) =>
      self._links.some((link) => link.meets(c)),
    getLinkGutter: () => 0,
    getMargin: (_d: Direction) => 0,
    getPadding: (_d: Direction) => 0,
  };
  return self as StubConnected;
}

export function stubDiagram(
  children: ConnectedRectangular[] = [],
  connections: Connection[] = [],
  layout: Layout | null = null,
): StubDiagram {
  const temps: Temporary[] = [];
  const self = {
    _contents: children,
    _connections: connections,
    _temps: temps,
    getID: () => "diagram",
    getType: () => DiagramElementType.DIAGRAM as const,
    getParent: () => null,
    getDepth: () => 0,
    getContainer: () => null,
    getContents: () => [...self._contents, ...(self._temps as unknown as DiagramElement[])],
    addTemporaryContent: (t: Temporary) => {
      self._temps.push(t);
    },
    getTraversalRule: (_d: Direction) => BorderTraversal.ALWAYS,
    getLayout: () => layout,
    getGridColumns: () => 0,
    getGridRows: () => 0,
    deepContains: (d: DiagramElement) =>
      d === self ||
      self._contents.some(
        (c) => c === d || c.deepContains(d),
      ),
    getRenderingInformation: () => ({}) as never,
    getContainerPosition: () => null,
    compareTo: (other: DiagramElement) => compareById(self, other),
    getConnectionsFor: (c: Connected) =>
      self._connections.filter((link) => link.getFrom() === c || link.getTo() === c),
  };

  for (const child of children) {
    (child as StubConnected)._container = self as unknown as Rectangular;
  }

  return self as StubDiagram;
}

export function stubUndirectedConnection(
  id: string,
  from: StubConnected,
  to: StubConnected,
): Connection {
  const ri: RouteRenderingInformation = {
    isContradicting: false,
    rendered: true,
  } as RouteRenderingInformation;

  const conn: Connection = {
    getID: () => id,
    getType: () => DiagramElementType.CONNECTION,
    getParent: () => from.getContainer(),
    getDepth: () => 1,
    getContainer: () => from.getContainer(),
    getRenderingInformation: () => ri,
    compareTo: (other: DiagramElement) => compareById(conn, other),
    getFrom: () => from,
    getTo: () => to,
    otherEnd: (end: Connected) => (end === from ? to : from),
    meets: (e: Connection | Connected | null) => {
      if (e == null) return false;
      if (typeof (e as Connection).getFrom === "function" && (e as Connection).getType?.() === DiagramElementType.CONNECTION) {
        const other = e as Connection;
        return (
          other.getFrom() === from ||
          other.getFrom() === to ||
          other.getTo() === from ||
          other.getTo() === to
        );
      }
      return e === from || e === to;
    },
    getDrawDirection: () => null,
    getDrawDirectionFrom: () => null,
    getFromDecoration: () => null as never,
    getToDecoration: () => null as never,
    getDecorationForEnd: () => null as never,
    getFromLabel: () => null,
    getToLabel: () => null,
    getRank: () => 0,
    getMargin: () => 0,
    getPadding: () => 0,
  };

  from._links.push(conn);
  to._links.push(conn);
  return conn;
}
